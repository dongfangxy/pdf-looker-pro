// Regression coverage for session/object-graph fixes that the original suites bypassed.
//   node tools/e2e-session-safety.mjs [baseUrl]
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

async function openFixture(file) {
  await page.goto(`${BASE}/?file=./fixtures/${file}&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('.page:not(.unrendered)').length > 0, { timeout: 30000 });
  await page.waitForTimeout(1200);
}

async function openBytes(bytes, name) {
  await page.evaluate(({ data, filename }) => {
    const file = new File([new Uint8Array(data)], filename, { type: 'application/pdf' });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const input = document.querySelector('#file-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { data: Array.from(bytes), name });
  await page.waitForTimeout(1800);
}

console.log('\n=== 1. 已保存批注在标签重复激活时不复制 ===');
await openFixture('test.pdf');
const pdfBytes = await page.evaluate(async () => {
  const store = window.__store();
  store.add({ page: 1, kind: 'rect', color: '#ff0000', rect: { x: 40, y: 40, w: 80, h: 50 } });
  store.add({ page: 2, kind: 'highlight', color: '#ffff00', rects: [{ x: 50, y: 80, w: 150, h: 20 }] });
  return Array.from(new Uint8Array(await window.__writePdf()));
});
await openBytes(pdfBytes, 'session-safety.pdf');
await page.waitForFunction(() => window.__store().count === 2, { timeout: 20000 });
await page.setInputFiles('#file-input', 'public/fixtures/large.pdf');
await page.waitForFunction(() => document.querySelectorAll('.page').length === 200, { timeout: 60000 });
await page.waitForTimeout(1000);
await page.locator('.doc-tab').nth(1).click();
await page.waitForTimeout(1800);
check('切回一次仍是 2 条', await page.evaluate(() => window.__store().count) === 2);
await page.locator('.doc-tab').nth(2).click();
await page.waitForTimeout(800);
await page.locator('.doc-tab').nth(1).click();
await page.waitForTimeout(1800);
check('再次切换仍不翻倍', await page.evaluate(() => window.__store().count) === 2);

console.log('\n=== 2. 删除最后一条后允许保存 ===');
await page.evaluate(() => {
  for (const item of [...window.__store().all]) window.__store().remove(item.id);
});
await page.waitForTimeout(400);
check('批注数为 0', await page.evaluate(() => window.__store().count) === 0);
const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
const saved = await page.evaluate(() => window.__savePdfNow());
const download = await downloadPromise;
const path = await download.path();
const { readFileSync } = await import('node:fs');
const bytes = [...readFileSync(path)];
const structure = await page.evaluate((data) => window.__annotStructure(data), bytes);
check('零批注也生成了下载/保存结果', saved === true && bytes.length > 0);
check('页面 Annots 为空且无嵌套数组', structure.every((entry) => entry.entries.length === 0), JSON.stringify(structure));

console.log('\n=== 3. 标签关闭的保存/不保存/取消 ===');
await openFixture('test.pdf');
await page.evaluate(() => window.__store().add({
  page: 1, kind: 'note', color: '#f0b429', rect: { x: 40, y: 40, w: 20, h: 20 }, note: 'close me',
}));
await page.waitForTimeout(300);
const closeButton = page.locator('.doc-tab.active .doc-tab-close');
await closeButton.click();
await page.waitForSelector('.modal-footer-three');
check('关闭提示提供三个选择', (await page.locator('.modal-footer-three button').count()) === 3);
await page.click('.modal-footer-three .modal-cancel');
await page.waitForTimeout(500);
check('取消后标签和批注都保留', (await page.locator('.doc-tab.active').count()) === 1
  && await page.evaluate(() => window.__store().count) === 1);

await closeButton.click();
await page.waitForSelector('.modal-footer-three');
await page.click('.modal-footer-three .modal-discard');
await page.waitForTimeout(900);
check('不保存后关闭并留下空标签', (await page.locator('.doc-tab').count()) === 1
  && await page.evaluate(() => document.querySelectorAll('.page').length === 0));

await page.setInputFiles('#file-input', 'public/fixtures/test.pdf');
await page.waitForFunction(() => document.querySelectorAll('.page').length === 24
  && window.__sessionState().count === 0, { timeout: 30000 });
await page.evaluate(() => window.__store().add({
  page: 1, kind: 'note', color: '#f0b429', rect: { x: 40, y: 40, w: 20, h: 20 }, note: 'save before close',
}));
await page.waitForTimeout(300);
const downloadForClose = page.waitForEvent('download', { timeout: 30000 });
await page.click('.doc-tab.active .doc-tab-close');
await page.waitForSelector('.modal-footer-three');
await page.click('.modal-footer-three .modal-confirm');
const closeDownload = await downloadForClose;
await page.waitForTimeout(1400);
check('保存并关闭会生成 PDF 下载', (await closeDownload.suggestedFilename()).endsWith('.pdf'));
check('保存成功后标签关闭', await page.evaluate(() => document.querySelectorAll('.page').length === 0));

check('无未捕获页面错误', errors.length === 0, errors.slice(0, 2).join(' | '));
await browser.close();
console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
if (failed) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exitCode = 1;
}
