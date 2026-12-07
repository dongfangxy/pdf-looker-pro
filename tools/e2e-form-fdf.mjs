// XFDF/FDF codecs plus real import into AcroForm fields.
//   node tools/e2e-form-fdf.mjs [baseUrl]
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
const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

try {
  await page.goto(`${BASE}/?file=./fixtures/form.pdf&debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__formState().fields.length === 2, { timeout: 30000 });
  await page.waitForTimeout(1200);

  console.log('\n=== 1. XFDF/FDF 编解码 ===');
  const sample = { name: 'Alice & <张>', reference: 'R-42', unicode: '中文' };
  const coded = await page.evaluate((values) => {
    const api = window.__formDataCodecs;
    const xfdf = api.xfdf(values);
    const fdf = api.fdf(values);
    return {
      xfdf,
      xfdfBack: api.decodeXfdf(xfdf),
      fdf,
      fdfBack: api.decodeFdf(fdf),
    };
  }, sample);
  check('XFDF 转义 XML 特殊字符', coded.xfdf.includes('Alice &amp; &lt;张&gt;'), coded.xfdf.slice(0, 260));
  check('XFDF 往返保留 Unicode', JSON.stringify(coded.xfdfBack) === JSON.stringify(sample), JSON.stringify(coded.xfdfBack));
  check('FDF 有 %FDF 文件头', Buffer.from(coded.fdf.slice(0, 5)).toString('latin1') === '%FDF-');
  check('FDF 往返保留字段值', JSON.stringify(coded.fdfBack) === JSON.stringify(sample), JSON.stringify(coded.fdfBack));

  console.log('\n=== 2. 通过真实文件选择导入 XFDF ===');
  const xfdf = `<?xml version="1.0" encoding="UTF-8"?><xfdf xmlns="http://ns.adobe.com/xfdf/"><fields>
    <field name="name"><value>XFDF Alice</value></field>
    <field name="reference"><value>REF-XFDF</value></field>
  </fields></xfdf>`;
  let chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1304"]').click();
  let chooser = await chooserPromise;
  await chooser.setFiles({ name: 'values.xfdf', mimeType: 'application/xml', buffer: Buffer.from(xfdf, 'utf8') });
  await page.waitForTimeout(600);
  let values = await page.evaluate(() => window.__formState().fields.map((field) => [field.name, field.value]));
  check('XFDF 填入两个字段', values.some(([name, value]) => name === 'name' && value === 'XFDF Alice')
    && values.some(([name, value]) => name === 'reference' && value === 'REF-XFDF'), JSON.stringify(values));
  check('导入后表单 dirty', await page.evaluate(() => window.__formState().dirty));

  console.log('\n=== 3. 通过真实文件选择导入 FDF ===');
  const fdfBytes = await page.evaluate(() => window.__formDataCodecs.fdf({ name: 'FDF Bob', reference: 'REF-FDF' }));
  chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1304"]').click();
  chooser = await chooserPromise;
  await chooser.setFiles({ name: 'values.fdf', mimeType: 'application/vnd.fdf', buffer: Buffer.from(fdfBytes) });
  await page.waitForTimeout(600);
  values = await page.evaluate(() => window.__formState().fields.map((field) => [field.name, field.value]));
  check('FDF 覆盖为新值', values.some(([name, value]) => name === 'name' && value === 'FDF Bob')
    && values.some(([name, value]) => name === 'reference' && value === 'REF-FDF'), JSON.stringify(values));

  console.log('\n=== 4. XFDF 导出下载 ===');
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1313"]').click();
  await page.waitForSelector('.modal-choice');
  await page.selectOption('.modal-choice-select', 'xfdf');
  await page.click('.modal-choice .modal-confirm');
  const download = await downloadPromise;
  const path = await download.path();
  const content = (await import('node:fs')).readFileSync(path, 'utf8');
  check('下载 .xfdf 且含当前字段', download.suggestedFilename().endsWith('.xfdf')
    && content.includes('FDF Bob') && content.includes('REF-FDF'), await download.suggestedFilename());

  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await browser.close();
}

console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
