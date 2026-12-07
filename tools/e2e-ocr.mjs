// Real offline OCR against an image-only PDF.
//   node tools/e2e-ocr.mjs [baseUrl]
import { chromium } from 'playwright';
import { existsSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 900 }, acceptDownloads: true });
const errors = [];
const external = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('request', (request) => {
  const url = request.url();
  if (/^https?:/.test(url) && !url.startsWith(BASE)) external.push(url);
});

try {
  if (!existsSync('public/fixtures/ocr-scan.pdf')) {
    execFileSync(process.execPath, ['tools/make-ocr-fixture.mjs', BASE], { stdio: 'inherit' });
  }
  if (existsSync('public/fixtures/ocr-scan.pdf')) copyFileSync('public/fixtures/ocr-scan.pdf', 'dist/fixtures/ocr-scan.pdf');
  await page.goto(`${BASE}/?file=./fixtures/ocr-scan.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sessionState().pageCount === 1, { timeout: 30000 });
  await page.waitForTimeout(1600);
  const textItems = await page.evaluate(() => document.querySelectorAll('.textLayer span').length);
  check('OCR 样本没有原文字层', textItems === 0, `${textItems} spans`);

  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1314"]').click();
  await page.waitForSelector('.ocr-range');
  await page.fill('.ocr-range', '1');
  await page.click('.modal .modal-confirm');
  await page.waitForSelector('.ocr-page pre', { timeout: 180000 });
  await page.waitForFunction(() => !document.querySelector('.ocr-save')?.disabled, { timeout: 180000 });
  const text = await page.locator('.ocr-page pre').textContent();
  console.log('OCR TEXT:', JSON.stringify(text));
  check('识别出英文标题', /OCR\s+VERIFICATION\s+2026/i.test(text ?? ''), text ?? '');
  check('识别出完整例句关键单词', /quick\s+brown\s+fox/i.test(text ?? '') && /lazy\s+dog/i.test(text ?? ''), text ?? '');
  check('识别出数字', /1234567890/.test(text ?? ''), text ?? '');
  check('结果对话框只有一个', await page.locator('.modal-ocr').count() === 1);
  check('没有访问外部 OCR/CDN 服务', external.length === 0, external.slice(0, 3).join(' | '));

  const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
  await page.click('.ocr-save');
  const download = await downloadPromise;
  check('可导出 OCR UTF-8 文本', (await download.suggestedFilename()).endsWith('.ocr.txt'), await download.suggestedFilename());

  if (existsSync('C:\\Windows\\Fonts\\simhei.ttf')) {
    if (!existsSync('public/fixtures/ocr-zh.pdf')) {
      execFileSync(process.execPath, ['tools/make-ocr-zh-fixture.mjs', BASE], { stdio: 'inherit' });
    }
    copyFileSync('public/fixtures/ocr-zh.pdf', 'dist/fixtures/ocr-zh.pdf');
    await page.goto(`${BASE}/?file=./fixtures/ocr-zh.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__sessionState().pageCount === 1, { timeout: 30000 });
    await page.waitForTimeout(1000);
    await page.click('#btn-more');
    await page.locator('.more-run[data-command="1314"]').click();
    await page.selectOption('.ocr-language', 'chi_sim+eng');
    await page.fill('.ocr-range', '1');
    await page.click('.modal .modal-confirm');
    await page.waitForFunction(() => !document.querySelector('.ocr-save')?.disabled, { timeout: 240000 });
    const chinese = await page.locator('.ocr-page pre').textContent();
    check('中文离线模型识别关键字', /离线文字识别测试/.test(chinese ?? '') && /阅读器文档/.test(chinese ?? ''), chinese ?? '');
  } else {
    console.log('  SKIP Chinese OCR: SimHei unavailable');
  }

  // Fail the first worker script once, then retry from the UI. A rejected
  // createWorker promise must not leave a permanently poisoned workerPromise.
  await page.goto(`${BASE}/?file=./fixtures/ocr-scan.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sessionState().pageCount === 1, { timeout: 30000 });
  await page.waitForTimeout(800);
  let failWorker = true;
  const blocked = [];
  const route = async (route) => {
    if (failWorker && route.request().url().includes('/ocr/worker.min.js')) {
      blocked.push(route.request().url());
      await route.fulfill({ status: 503, contentType: 'text/javascript', body: 'injected startup failure' });
      return;
    }
    await route.continue();
  };
  await page.route('**/ocr/worker.min.js', route);
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1314"]').click();
  await page.fill('.ocr-range', '1');
  await page.click('.modal .modal-confirm');
  await page.waitForFunction(() => document.querySelector('.ocr-progress')?.classList.contains('ocr-error'), { timeout: 30000 });
  check('worker 首次加载失败显示错误而不是假成功', blocked.length === 1 && await page.locator('.ocr-error').count() === 1);
  await page.click('.modal-ocr .modal-confirm');
  failWorker = false;
  await page.unroute('**/ocr/worker.min.js', route);
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1314"]').click();
  await page.fill('.ocr-range', '1');
  await page.click('.modal .modal-confirm');
  await page.waitForSelector('.ocr-page pre', { timeout: 180000 });
  await page.waitForFunction(() => !document.querySelector('.ocr-save')?.disabled, { timeout: 180000 });
  const retryText = await page.locator('.ocr-page pre').textContent();
  check('worker 加载失败后可重试并完成识别', /OCR\s+VERIFICATION\s+2026/i.test(retryText ?? ''), retryText ?? '');

  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 4).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
  const progress = await page.locator('.ocr-progress').textContent().catch(() => '');
  if (progress) console.error('OCR progress:', progress);
} finally {
  await browser.close();
}

console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
