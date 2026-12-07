// Verifies point-by-point polygon/polyline/cloud drawing, vertex editing and PDF I/O.
//
//   node tools/e2e-polygons.mjs [baseUrl]
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

let passed = 0;
let failed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`);
  }
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});

await page.goto(`${BASE}/?file=./fixtures/test.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('.page:not(.unrendered)').length > 0, { timeout: 30000 });
await page.waitForTimeout(800);

await page.evaluate(() => {
  const scroll = document.querySelector('#scroll-container');
  if (scroll) scroll.scrollTop = 0;
});
await page.waitForTimeout(700);

async function pageOrigin() {
  return page.evaluate(() => {
    const element = document.querySelector('.page[data-page="1"]') ?? document.querySelector('.page');
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  });
}

const origin = await pageOrigin();
check('测试页已布局', origin !== null);
if (!origin) throw new Error('No page element');

// Coordinates below are screen offsets inside the page. The fixture is 595x842 pt;
// use its actual displayed size so the test also works at fit-width zoom.
function screen(x, y) {
  return { x: origin.left + x * origin.width / 595, y: origin.top + y * origin.height / 842 };
}

async function clickPoint(x, y) {
  const p = screen(x, y);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(90);
}

async function chooseCommand(command) {
  await page.click('#btn-more');
  await page.locator(`.more-run[data-command="${command}"]`).click();
  await page.waitForTimeout(200);
}

async function drawShape(command, points, finish = 'enter') {
  await chooseCommand(command);
  for (const [x, y] of points) await clickPoint(x, y);
  if (finish === 'enter') await page.keyboard.press('Enter');
  else {
    const last = points[points.length - 1];
    const p = screen(last[0], last[1]);
    await page.mouse.dblclick(p.x, p.y, { delay: 80 });
  }
  await page.waitForTimeout(350);
}

console.log('\n=== 1. 逐点绘制三种图形 ===');
{
  await drawShape(1118, [[100, 100], [240, 120], [210, 230], [90, 200]]);
  await page.waitForTimeout(350);
  const polygon = await page.evaluate(() => window.__store().all.find((item) => item.kind === 'polygon'));
  check('多边形有 4 个顶点', polygon?.strokes?.[0]?.length === 4, JSON.stringify(polygon?.strokes?.[0]?.length));

  await drawShape(1119, [[310, 100], [390, 140], [470, 110]], 'double');
  const polyline = await page.evaluate(() => window.__store().all.at(-1));
  check('双击完成折线且末点不重复', polyline?.kind === 'polyline' && polyline.strokes?.[0]?.length === 3, JSON.stringify(polyline?.strokes?.[0]?.length));

  await drawShape(1125, [[310, 210], [470, 210], [470, 310], [310, 310]]);
  const cloud = await page.evaluate(() => window.__store().all.at(-1));
  check('云线有 4 个顶点', cloud?.kind === 'cloud' && cloud.strokes?.[0]?.length === 4);
  check('页面画出云线路径', await page.locator('.annot-cloud path').count() >= 1);
  check('创建后回到选取工具', await page.evaluate(() => document.querySelector('#scroll-container')?.getAttribute('data-tool') === 'pointer'));
}

console.log('\n=== 2. 取消与点数不足 ===');
{
  const before = await page.evaluate(() => window.__store().count);
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1118"]').click();
  await page.waitForTimeout(150);
  await clickPoint(120, 600);
  await clickPoint(180, 620);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Esc 取消不增加批注', (await page.evaluate(() => window.__store().count)) === before);
  check('草稿已移除', await page.locator('.annot-point-draft').count() === 0);
}

console.log('\n=== 3. 顶点编辑 ===');
{
  const polygon = await page.evaluate(() => window.__store().all.find((item) => item.kind === 'polygon'));
  check('可选中多边形', polygon != null);
  if (!polygon) throw new Error('Polygon missing');
  await clickPoint(polygon.strokes[0][0].x + 30, polygon.strokes[0][0].y + 30);
  await page.waitForTimeout(250);
  const handles = page.locator(`.annot-vertex[data-annot-id="${polygon.id}"]`);
  check('每个顶点都有把手', (await handles.count()) === 4, `${await handles.count()}`);
  const before = polygon.strokes[0][1];
  const handle = handles.nth(1);
  const box = await handle.boundingBox();
  check('顶点把手可见', box !== null && box.width >= 8);
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const target = screen(280, 150);
    await page.mouse.move(target.x, target.y, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(350);
  }
  const after = await page.evaluate((id) => window.__store().byId(id), polygon.id);
  const moved = after?.strokes?.[0]?.[1];
  check('拖动顶点改变几何', moved && Math.hypot(moved.x - before.x, moved.y - before.y) > 15, JSON.stringify({ before, after: moved }));
}

console.log('\n=== 4. PDF 双向往返 ===');
{
  const roundTrip = await page.evaluate(async () => {
    const bytes = await window.__writePdf();
    const annotations = await window.__loadPdfAnnotations(bytes);
    const imported = await window.__importFromPdf(bytes);
    let latin = '';
    for (const byte of bytes) latin += String.fromCharCode(byte);
    return {
      annotations,
      imported,
      cloudEffect: /\/BE\s*<<[^>]*\/S \/C/.test(latin),
      polygonIntent: /\/IT \/PolygonCloud/.test(latin),
      vertices: annotations.filter((item) => item.subtype === 'Polygon' || item.subtype === 'PolyLine').map((item) => ({
        subtype: item.subtype,
        count: item.vertices?.length ?? 0,
      })),
    };
  });
  const polygon = roundTrip.annotations.find((item) => item.subtype === 'Polygon' && item.vertices?.length === 8 && item.id == null);
  check('pdf.js 读回多边形/云线及顶点', roundTrip.vertices.filter((v) => v.count === 8).length >= 2, JSON.stringify(roundTrip.vertices));
  check('pdf.js 读回折线', roundTrip.vertices.some((v) => v.subtype === 'PolyLine' && v.count === 6), JSON.stringify(roundTrip.vertices));
  check('云线写入标准 /BE /S /C 效果', roundTrip.cloudEffect);
  check('云线写入 PolygonCloud 意图', roundTrip.polygonIntent);
  check('pdf.js 能解析全部新增批注', roundTrip.annotations.length === 3, `${roundTrip.annotations.length}`);
  const kinds = roundTrip.imported.map((item) => item.kind).sort();
  check('自有解析器恢复三种私有类型', ['cloud', 'polygon', 'polyline'].every((kind) => kinds.includes(kind)), kinds.join(','));
  const importedPolygon = roundTrip.imported.find((item) => item.kind === 'polygon');
  check('顶点坐标往返有效', importedPolygon?.strokes?.[0]?.length === 4
    && importedPolygon.strokes[0].every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)), JSON.stringify(importedPolygon?.strokes));
  check('没有未捕获页面错误', pageErrors.length === 0, pageErrors.join(' | '));
  check('没有控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '));
  check('至少一个闭合多边形可被独立读回', polygon !== undefined);
}

console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
if (failed > 0) console.log(`失败项: ${failures.join('; ')}`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
