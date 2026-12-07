// Proves async page operations stay attached to the session that started them.
//   node tools/e2e-session-race.mjs [baseUrl]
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
await page.goto(`${BASE}/?file=./fixtures/test.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('.page').length === 24, { timeout: 30000 });
await page.waitForTimeout(900);
await page.evaluate(() => window.__store().add({
  page: 2, kind: 'note', color: '#f0b429', rect: { x: 50, y: 50, w: 20, h: 20 }, note: 'session A',
}));
await page.setInputFiles('#file-input', 'public/fixtures/large.pdf');
await page.waitForFunction(() => document.querySelectorAll('.page').length === 200, { timeout: 60000 });
await page.waitForTimeout(1000);

// Start on A, then switch to B while the rewrite is artificially delayed.
await page.locator('.doc-tab').first().click();
await page.waitForTimeout(1200);
await page.evaluate(() => window.__setRewriteDelay(2500));
await page.click('#btn-more');
await page.locator('.more-run[data-command="1240"]').click();
await page.waitForSelector('.modal-pageops');
await page.fill('.modal-pageops .print-range-input', '1');
await page.click('.modal-pageops .modal-confirm');
await page.waitForTimeout(300);
await page.locator('.doc-tab').nth(1).click();
await page.waitForTimeout(500);
const during = await page.evaluate(() => ({ pages: window.__viewer.pageCount, notes: window.__store().count }));
check('等待期间切到 B，视图仍是 200 页且无 A 的批注', during.pages === 200 && during.notes === 0, JSON.stringify(during));
await page.waitForTimeout(4000);
const after = await page.evaluate(() => ({
  pages: window.__viewer.pageCount,
  notes: window.__store().count,
  title: document.querySelector('#doc-title')?.textContent ?? '',
}));
check('A 的后台重写没有替换 B 的文档', after.pages === 200 && after.notes === 0, JSON.stringify(after));

await page.locator('.doc-tab').first().click();
await page.waitForTimeout(1800);
const a = await page.evaluate(() => ({ pages: window.__viewer.pageCount, notes: window.__store().count }));
check('回到 A 后重写结果属于 A：23 页、批注保留', a.pages === 23 && a.notes === 1, JSON.stringify(a));
check('无未捕获页面错误', errors.length === 0, errors.join(' | '));
await page.evaluate(() => window.__setRewriteDelay(0));
await browser.close();
console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
