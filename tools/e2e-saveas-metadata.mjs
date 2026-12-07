// Save As and legacy /Info editing, verified through real downloads and reopening.
//   node tools/e2e-saveas-metadata.mjs [baseUrl]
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

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

async function openFixture(file = 'test.pdf') {
  await page.goto(`${BASE}/?file=./fixtures/${file}&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sessionState().pageCount > 0, { timeout: 30000 });
  await page.waitForTimeout(1400);
}

async function saveViaHook(hook) {
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
  const result = await page.evaluate((name) => window[name](), hook);
  const download = await downloadPromise;
  const path = await download.path();
  return { result, bytes: readFileSync(path), name: download.suggestedFilename() };
}

async function reopen(bytes, name) {
  await page.evaluate(({ data, fileName }) => {
    const file = new File([Uint8Array.from(data)], fileName, { type: 'application/pdf' });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const input = document.querySelector('#file-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { data: [...bytes], fileName: name });
  await page.waitForTimeout(2300);
}

try {
  console.log('\n=== 1. 另存为强制选择新目标 ===');
  await openFixture();
  const original = readFileSync('public/fixtures/test.pdf');
  const saved = await saveViaHook('__saveAsPdf');
  check('无修改时另存为仍生成 PDF', saved.result === true && saved.bytes.length > 10000, `${saved.bytes.length}`);
  check('下载名保留 PDF 扩展名', saved.name.endsWith('.pdf'), saved.name);
  check('浏览器路径不覆盖原 fixture', readFileSync('public/fixtures/test.pdf').equals(original));
  check('另存后 dirty 清除', await page.evaluate(() => !window.__sessionState().dirty));

  console.log('\n=== 2. 属性编辑器暂存并写入 /Info ===');
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1124"]').click();
  await page.waitForSelector('.metadata-editor');
  check('原有六行只读属性仍在', await page.locator('.modal-property').count() === 6);
  await page.fill('[data-metadata-key="title"]', '测试标题 <PDF> & 中文');
  await page.fill('[data-metadata-key="author"]', 'Paolu');
  await page.fill('[data-metadata-key="subject"]', '属性写入验证');
  await page.fill('[data-metadata-key="keywords"]', 'test, metadata, 关键词');
  await page.click('.metadata-save');
  await page.waitForTimeout(250);
  const staged = await page.evaluate(() => window.__metadataState());
  check('应用后标记 metadata dirty', staged.dirty === true && staged.title.includes('测试标题'), JSON.stringify(staged));
  await page.click('.modal-dialog .modal-confirm, .modal .modal-confirm');
  const withMetadata = await saveViaHook('__savePdfNow');
  check('保存成功且文件增大', withMetadata.bytes.length >= saved.bytes.length, `${withMetadata.bytes.length}`);
  check('保存后 metadata dirty 清除', await page.evaluate(() => window.__metadataState().dirty === false));

  console.log('\n=== 3. 真实重开后 pdf.js 读到元数据 ===');
  await reopen(withMetadata.bytes, 'metadata-edited.pdf');
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1124"]').click();
  await page.waitForSelector('.metadata-editor');
  const values = await page.locator('.metadata-editor input').evaluateAll((inputs) => Object.fromEntries(inputs.map((input) => [input.dataset.metadataKey, input.value])));
  check('标题 Unicode/XML 特殊字符完整', values.title === '测试标题 <PDF> & 中文', values.title);
  check('作者正确', values.author === 'Paolu', values.author);
  check('主题正确', values.subject === '属性写入验证', values.subject);
  check('关键词正确', values.keywords === 'test, metadata, 关键词', values.keywords);
  await page.click('.modal .modal-confirm');

  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await browser.close();
}

console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
