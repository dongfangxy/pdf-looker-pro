// Free-form measurements and binary image stamps.
//   node tools/e2e-free-measure-image.mjs [baseUrl]
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
await page.goto(`${BASE}/?file=./fixtures/test.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('.page:not(.unrendered)').length > 0, { timeout: 30000 });
await page.waitForTimeout(800);
await page.evaluate(() => { const scroll = document.querySelector('#scroll-container'); if (scroll) scroll.scrollTop = 0; });
await page.waitForTimeout(500);
const origin = await page.evaluate(() => {
  const rect = document.querySelector('.page[data-page="1"]').getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
});
const click = async (x, y) => {
  const px = origin.left + x * origin.width / 595;
  const py = origin.top + y * origin.height / 842;
  await page.mouse.click(px, py);
  await page.waitForTimeout(100);
};
async function command(id) {
  await page.click('#btn-more');
  await page.locator(`.more-run[data-command="${id}"]`).click();
  await page.waitForTimeout(200);
}

console.log('\n=== 1. 任意面积和折线周长 ===');
await command(1126);
for (const [x, y] of [[80, 100], [260, 110], [220, 240], [100, 210]]) await click(x, y);
await page.keyboard.press('Enter');
await page.waitForTimeout(350);
const area = await page.evaluate(() => window.__store().all.find((item) => item.kind === 'measure-free-area'));
check('自由面积保留 4 个顶点', area?.strokes?.[0]?.length === 4);
check('面积标签包含 mm²', /mm²/.test(await page.locator('.annot-measure-label').last().textContent() ?? ''));

await command(1127);
for (const [x, y] of [[310, 100], [390, 150], [480, 110]]) await click(x, y);
await page.keyboard.press('Enter');
await page.waitForTimeout(350);
const perimeter = await page.evaluate(() => window.__store().all.find((item) => item.kind === 'measure-free-perimeter'));
check('自由周长保留 3 个顶点', perimeter?.strokes?.[0]?.length === 3);
check('周长标签包含 mm', /mm/.test(await page.locator('.annot-measure-label').last().textContent() ?? ''));

console.log('\n=== 2. 图片图章 ===');
// 8x6 JPEG generated in the page, transferred as a plain byte array for the test hook.
const jpeg = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 8; canvas.height = 6;
  const context = canvas.getContext('2d');
  context.fillStyle = '#e0342f'; context.fillRect(0, 0, 8, 6);
  const binary = atob(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]);
  return Array.from(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
});
await page.evaluate((bytes) => window.__armImageStamp(bytes, 8, 6), jpeg);
await click(180, 340);
await page.waitForTimeout(400);
const stamp = await page.evaluate(() => window.__store().all.find((item) => item.kind === 'image-stamp'));
check('点击后创建图片图章并保留 JPEG', stamp?.image?.bytes?.length > 100 && stamp.image.width === 8, `${stamp?.image?.bytes?.length}`);
check('页面使用图片背景显示', await page.locator('.annot-image-stamp').count() === 1);

console.log('\n=== 3. PDF 二进制结构和往返 ===');
const roundTrip = await page.evaluate(async () => {
  const bytes = await window.__writePdf();
  const annotations = await window.__loadPdfAnnotations(bytes);
  const imported = await window.__importFromPdf(bytes);
  return {
    bytes: Array.from(bytes),
    annotations,
    imported,
    length: bytes.length,
  };
});
const imageAnnotation = roundTrip.annotations.find((item) => item.subtype === 'Stamp');
check('pdf.js 能解析图片图章外观', !!imageAnnotation, JSON.stringify(imageAnnotation?.rect));
const importedImage = roundTrip.imported.find((item) => item.kind === 'image-stamp');
check('自有解析器恢复图片字节和尺寸', importedImage?.image?.bytes?.length > 100
  && importedImage.image.width === 8 && importedImage.image.height === 6,
JSON.stringify(roundTrip.imported.filter((a) => a.kind === 'image-stamp').map((a) => ({ kind: a.kind, hasImage: !!a.image, keys: Object.keys(a) }))));
check('自由测量类型和顶点往返', roundTrip.imported.some((a) => a.kind === 'measure-free-area' && a.strokes?.[0]?.length === 4)
  && roundTrip.imported.some((a) => a.kind === 'measure-free-perimeter' && a.strokes?.[0]?.length === 3));

// Open the saved bytes as a real new document, not just through the parser.
const reopened = await page.evaluate(async (data) => {
  const file = new File([Uint8Array.from(data)], 'image-stamp-roundtrip.pdf', { type: 'application/pdf' });
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const input = document.querySelector('#file-input');
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 2200));
  return {
    count: window.__store().count,
    image: window.__store().all.find((item) => item.kind === 'image-stamp')?.image?.bytes?.length ?? 0,
    painted: document.querySelectorAll('.annot-image-stamp').length,
  };
}, roundTrip.bytes);
check('真实重开后图片图章仍在并绘制', reopened.count === 3 && reopened.image > 100 && reopened.painted === 1, JSON.stringify(reopened));
check('写出的文件可独立解析且长度合理', roundTrip.length > 20000, `${roundTrip.length}`);
check('无未捕获页面错误', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
