// Encrypted-source behaviour: password retry/read, refusal of direct write-back,
// and a genuinely unencrypted image-only copy.
// Set ENCRYPTED_PDF and ENCRYPTED_PASSWORD to run against a local sample.
//   node tools/e2e-encrypted.mjs [baseUrl]
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const sample = process.env.ENCRYPTED_PDF;
const password = process.env.ENCRYPTED_PASSWORD;
if (!sample || !password || !existsSync(sample)) {
  console.log('SKIP: set ENCRYPTED_PDF and ENCRYPTED_PASSWORD to an encrypted test sample');
  process.exit(0);
}
const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
}

const original = readFileSync(sample);
const beforeHash = createHash('sha256').update(original).digest('hex');
const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const errors = [];
let directDownload = false;
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('download', () => { directDownload = true; });

async function openEncrypted() {
  await page.goto(`${BASE}/?debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.setInputFiles('#file-input', sample);
  await page.waitForSelector('.modal-input[type=password]', { timeout: 15000 });
  await page.fill('.modal-input[type=password]', 'definitely-wrong');
  await page.click('.modal-confirm');
  await page.waitForTimeout(900);
  check('错误密码可以重试', await page.locator('.modal-input[type=password]').count() === 1);
  await page.fill('.modal-input[type=password]', password);
  await page.click('.modal-confirm');
  await page.waitForFunction(() => document.querySelectorAll('.page').length > 0, { timeout: 30000 });
  await page.waitForTimeout(1200);
  check('正确密码打开文档', await page.evaluate(() => window.__viewer.hasDocument));
}

try {
  await openEncrypted();
  const pageCount = await page.evaluate(() => window.__sessionState().pageCount);

  console.log('\n=== 1. 拒绝直接写回并提供图像化副本 ===');
  const downloadPromise = page.waitForEvent('download', { timeout: 120000 });
  const saveResultPromise = page.evaluate(async () => window.__savePdfNow());
  await page.waitForSelector('.modal-confirm-box');
  const askText = await page.locator('.modal-confirm-box .modal-message').textContent();
  check('保存失败后明确询问图像化副本', askText.includes('图像化'), askText);
  await page.click('.modal-confirm-box .modal-confirm');
  const saveResult = await saveResultPromise;
  const download = await downloadPromise;
  const path = await download.path();
  const copy = readFileSync(path);
  check('直接保存返回 false，但副本成功下载', saveResult === false && copy.length > 5000, `${copy.length} 字节`);
  check('下载名明确标记 image-only', (await download.suggestedFilename()).includes('image-only'), await download.suggestedFilename());
  check('输出不含 /Encrypt 安全处理器', !/\/Encrypt\b/.test(copy.toString('latin1')));
  check('输出包含 JPEG 页面图像', copy.includes(Buffer.from('/Filter /DCTDecode')));
  check('原加密样本未被修改', createHash('sha256').update(readFileSync(sample)).digest('hex') === beforeHash);

  console.log('\n=== 2. 无密码真实重开并核对页数/文字层 ===');
  await page.evaluate(({ data, fileName }) => {
    const file = new File([Uint8Array.from(data)], fileName, { type: 'application/pdf' });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const input = document.querySelector('#file-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { data: [...copy], fileName: 'encrypted-image-only.pdf' });
  await page.waitForFunction(() => window.__viewer.pageCount > 0, { timeout: 30000 });
  await page.waitForTimeout(1800);
  const reopenedPages = await page.evaluate(() => window.__sessionState().pageCount);
  check('重开过程没有再次要求密码', await page.locator('.modal-input[type=password]').count() === 0);
  check('页数与原件一致', reopenedPages === pageCount, `${reopenedPages} / ${pageCount}`);

  // Use pdf.js through the app's own module graph via a temporary object URL is not
  // available in preview; the reopened viewer proves parsing. Check the generated
  // content stream directly for text-showing operators instead of claiming text loss
  // from an absent UI feature.
  const latin1 = copy.toString('latin1');
  const streamBodies = [...latin1.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((match) => match[1]);
  const contentStreams = streamBodies.filter((body) => /(?:^|\s)\/Im0\s+Do/.test(body));
  const hasTextOperators = contentStreams.some((body) => /\b(?:Tj|TJ|Tf|BT|ET)\b/.test(body));
  check('页面内容只有图像绘制，没有文字对象', contentStreams.length === pageCount && !hasTextOperators,
    `${contentStreams.length} 个图像内容流`);
  check('新 PDF 没有 AcroForm/Names/Outlines 结构', !/\/(?:AcroForm|EmbeddedFiles|Outlines)\b/.test(latin1));

  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await browser.close();
}

console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
