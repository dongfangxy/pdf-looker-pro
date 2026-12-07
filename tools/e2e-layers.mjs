// Optional-content visibility survives a real close/reopen.
//   node tools/e2e-layers.mjs [baseUrl]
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
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

async function openLayers() {
  await page.goto(`${BASE}/?file=./fixtures/layers.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sessionState().pageCount === 1, { timeout: 30000 });
  await page.waitForTimeout(1400);
}

async function openDialog() {
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1308"]').click();
  await page.waitForSelector('.modal-layers');
  await page.waitForTimeout(200);
}

async function checkboxes() {
  return page.locator('.modal-layers .layer-row input[type=checkbox]').evaluateAll((inputs) => inputs.map((input) => ({
    name: input.parentElement?.querySelector('span')?.textContent ?? '',
    checked: input.checked,
  })));
}

try {
  await openLayers();
  await openDialog();
  let layers = await checkboxes();
  check('样本识别出两个可选内容图层', layers.length === 2, JSON.stringify(layers));
  check('初始均可见', layers.every((layer) => layer.checked));

  const red = page.locator('.modal-layers .layer-row').filter({ hasText: 'Red layer' }).locator('input');
  await red.uncheck();
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('pdfreader.layers.v1');
    return raw ? JSON.parse(raw) : null;
  });
  const entries = stored ? Object.values(stored).flat() : [];
  check('切换后按文档保存可见性', entries.some((entry) => entry.name === 'Red layer' && entry.visible === false), JSON.stringify(stored));
  await page.click('.modal-layers .modal-confirm');
  await page.waitForTimeout(300);

  // Re-open the same URL in a fresh page: this is a new pdf.js document and a new
  // viewer, not merely switching tabs with an in-memory config.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sessionState().pageCount === 1, { timeout: 30000 });
  await page.waitForTimeout(1600);
  await openDialog();
  layers = await checkboxes();
  check('真实重开后 Red layer 仍隐藏', layers.find((layer) => layer.name === 'Red layer')?.checked === false, JSON.stringify(layers));
  check('另一图层仍保持可见', layers.find((layer) => layer.name === 'Blue layer')?.checked === true, JSON.stringify(layers));

  await page.locator('.modal-layers .layer-row').filter({ hasText: 'Red layer' }).locator('input').check();
  await page.waitForTimeout(600);
  await page.click('.modal-layers .modal-confirm');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sessionState().pageCount === 1, { timeout: 30000 });
  await page.waitForTimeout(1400);
  await openDialog();
  layers = await checkboxes();
  check('再次开启后偏好同步更新', layers.every((layer) => layer.checked), JSON.stringify(layers));
  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await browser.close();
}

console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
