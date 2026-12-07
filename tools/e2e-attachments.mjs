// Document-level attachment add / replace / delete, save and real reopen.
//   node tools/e2e-attachments.mjs [baseUrl]
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
}

const helloV1 = Buffer.from('hello attachment version 1\n', 'utf8');
const helloV2 = Buffer.from([0x68, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0xff, 0x0a]);
const chinese = Buffer.from('附件内容往返\n', 'utf8');

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

async function openFixture() {
  await page.goto(`${BASE}/?file=./fixtures/test.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('.page:not(.unrendered)').length > 0, { timeout: 30000 });
  await page.waitForTimeout(900);
}

async function openAttachments() {
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1307"]').click();
  await page.waitForSelector('.modal-attachments');
  await page.waitForTimeout(250);
}

async function pickFile(name, mime, bytes) {
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
  await page.click('.modal-attachments .attachment-add');
  const chooser = await chooserPromise;
  await chooser.setFiles({ name, mimeType: mime, buffer: bytes });
  await page.waitForTimeout(450);
}

async function rowNames() {
  return page.locator('.modal-attachments .attachment-name').allTextContents();
}

async function savePdf() {
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
  const saved = await page.evaluate(async () => window.__savePdfNow());
  const download = await downloadPromise;
  const path = await download.path();
  const bytes = readFileSync(path);
  check('保存命令成功并下载 PDF', saved === true && bytes.length > 10000, `${bytes.length} 字节`);
  return bytes;
}

async function reopen(bytes, name) {
  const expectedLength = bytes.length;
  if (await page.locator('.modal-attachments').count() > 0) {
    await page.click('.modal-attachments .modal-confirm');
    await page.waitForTimeout(150);
  }
  await page.evaluate(async ({ data, fileName }) => {
    const file = new File([Uint8Array.from(data)], fileName, { type: 'application/pdf' });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const input = document.querySelector('#file-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { data: [...bytes], fileName: name });
  await page.waitForFunction((length) => window.__sessionState().bytesLength === length, expectedLength, { timeout: 30000 });
  await page.waitForTimeout(1800);
}

async function downloadRow(name) {
  const row = page.locator('.modal-attachments .attachment-row').filter({ hasText: name }).first();
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await row.locator('button', { hasText: '保存副本' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  return readFileSync(path);
}

try {
  console.log('\n=== 1. 添加两个附件 ===');
  await openFixture();
  const sourceBefore = readFileSync('public/fixtures/test.pdf');
  await openAttachments();
  check('初始没有附件行', (await rowNames()).length === 0, JSON.stringify(await rowNames()));
  await pickFile('hello.txt', 'text/plain', helloV1);
  await pickFile('说明.txt', 'text/plain', chinese);
  let names = await rowNames();
  check('添加后显示两行', names.length === 2 && names.includes('hello.txt') && names.includes('说明.txt'), JSON.stringify(names));
  check('标签显示未保存标记', (await page.locator('.doc-tab.active').getAttribute('class') ?? '').includes('dirty'));

  console.log('\n=== 2. 同名替换并保存 ===');
  await pickFile('hello.txt', 'text/plain', helloV2);
  await page.waitForSelector('.modal-confirm-box');
  await page.click('.modal-confirm-box .modal-confirm');
  await page.waitForTimeout(500);
  names = await rowNames();
  check('同名替换没有产生重复行', names.filter((name) => name === 'hello.txt').length === 1 && names.length === 2, JSON.stringify(names));
  const savedWithFiles = await savePdf();
  const latin1 = savedWithFiles.toString('latin1');
  check('MIME 名称按 PDF 名称规则转义', /\/Subtype\s*\/text#2[fF]plain/.test(latin1));
  check('原始 fixture 未被浏览器下载路径覆盖', readFileSync('public/fixtures/test.pdf').equals(sourceBefore));

  console.log('\n=== 3. 真实重开并取回内容 ===');
  await reopen(savedWithFiles, 'attachments-added.pdf');
  await openAttachments();
  names = await rowNames();
  check('重开后两个附件都在', names.length === 2 && names.includes('hello.txt') && names.includes('说明.txt'), JSON.stringify(names));
  const helloContent = await downloadRow('hello.txt');
  const chineseContent = await downloadRow('说明.txt');
  check('替换后的二进制内容完全一致', helloContent.equals(helloV2), `${helloContent.length} 字节`);
  check('Unicode 文件名与 UTF-8 内容往返', chineseContent.equals(chinese), JSON.stringify(chineseContent.toString('utf8')));

  console.log('\n=== 4. 删除一个附件，再次保存并重开 ===');
  const helloRow = page.locator('.modal-attachments .attachment-row').filter({ hasText: 'hello.txt' }).first();
  await helloRow.locator('.attachment-delete').click();
  await page.waitForSelector('.modal-confirm-box');
  await page.click('.modal-confirm-box .modal-confirm');
  await page.waitForTimeout(500);
  names = await rowNames();
  check('确认后列表只剩说明.txt', names.length === 1 && names[0] === '说明.txt', JSON.stringify(names));
  const savedAfterDelete = await savePdf();
  await reopen(savedAfterDelete, 'attachments-deleted.pdf');
  await openAttachments();
  names = await rowNames();
  check('删除保存并重开后不再出现', names.length === 1 && names[0] === '说明.txt', JSON.stringify(names));
  const remaining = await downloadRow('说明.txt');
  check('未删除的附件内容保持不变', remaining.equals(chinese));

  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await browser.close();
}

console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
