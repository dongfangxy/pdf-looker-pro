// Fills real AcroForm fields, saves through the browser download path and reopens.
// Run after `npm run build` with the preview server running.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
await page.goto(`${BASE}/?file=./fixtures/form.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('.page:not(.unrendered)').length > 0, { timeout: 30000 });
await page.waitForTimeout(1600);

const before = await page.evaluate(() => window.__formState());
check('读取两个文本字段', before.fields.length === 2 && before.fields.every((f) => f.kind === 'text'), JSON.stringify(before.fields));
await page.evaluate(() => {
  const fields = window.__formState().fields;
  window.__formSet(fields[0].id, 'Alice');
  window.__formSet(fields[1].id, 'Reference 42');
});
check('修改后标记 dirty', await page.evaluate(() => window.__formState().dirty));
const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
await page.evaluate(() => window.__savePdfNow());
const download = await downloadPromise;
const path = await download.path();
const bytes = [...readFileSync(path)];
await page.evaluate((data) => {
  const file = new File([new Uint8Array(data)], 'form-filled.pdf', { type: 'application/pdf' });
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const input = document.querySelector('#file-input');
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}, bytes);
await page.waitForTimeout(2200);
const after = await page.evaluate(() => window.__formState());
check('保存并重开后第一个值保留', after.fields.some((f) => f.name === 'name' && f.value === 'Alice'), JSON.stringify(after.fields));
check('保存并重开后第二个值保留', after.fields.some((f) => f.name === 'reference' && f.value === 'Reference 42'));
check('重开后表单为干净状态', !after.dirty);
check('无未捕获页面错误', errors.length === 0, errors.slice(0, 2).join(' | '));
await browser.close();
console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
if (failed) process.exitCode = 1;
