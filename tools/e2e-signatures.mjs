// Real CMS signature verification, tamper detection and coverage reporting.
// Set SIGNED_PDF to a detached adbe.pkcs7.detached sample. The generated
// public/fixtures/signed.pdf is a pyHanko self-signed test document.
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const SIGNED = process.env.SIGNED_PDF ?? 'public/fixtures/signed.pdf';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? `  ${detail}` : ''}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? `  ${detail}` : ''}`); }
}
if (!existsSync(SIGNED)) {
  console.log('SKIP: signed sample missing:', SIGNED);
  process.exit(0);
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

async function openBytes(bytes, name) {
  await page.evaluate(({ data, fileName }) => {
    const file = new File([Uint8Array.from(data)], fileName, { type: 'application/pdf' });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const input = document.querySelector('#file-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { data: [...bytes], fileName: name });
  await page.waitForTimeout(2400);
}

try {
  const bytes = readFileSync(SIGNED);
  await page.goto(`${BASE}/?debug=p5`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await openBytes(bytes, 'signed.pdf');
  const metadata = await page.evaluate(() => window.__signatureState());
  check('pdf.js 识别出签名字段', metadata.length >= 1, JSON.stringify(metadata).slice(0, 500));
  const result = await page.evaluate(async () => window.__verifyFirstSignature());
  console.log('VERIFY RESULT:', JSON.stringify(result));
  check('真实 CMS 签名值与摘要有效', result?.valid === true, result?.message);
  check('证书信息被解析', result?.certificates?.length >= 1 && result.certificates[0].subject.includes('PDF Looker Test Signer'),
    JSON.stringify(result?.certificates));
  check('签名覆盖到当前文件末尾', result?.wholeDocument === true);

  await page.click('#btn-more');
  await page.locator('.more-run[data-command="1315"]').click();
  await page.waitForSelector('.signature-row');
  await page.waitForTimeout(1200);
  check('签名面板显示有效结论', await page.locator('.signature-verdict.valid').count() >= 1);
  check('面板明确不内置根证书信任', (await page.locator('.signature-trust-note').textContent()).includes('信任'));
  await page.click('.modal-signatures .modal-confirm');

  // Flip a byte inside the first signed segment while leaving xref/structure
  // parseable enough for pdf.js to return the same ByteRange. This proves the
  // digest path is actually exercised rather than merely parsing the CMS.
  const tampered = Buffer.from(bytes);
  const range = metadata[0]?.byteRange;
  if (Array.isArray(range) && range[1] > 100) {
    const offset = Math.min(range[0] + 100, range[1] - 20);
    tampered[offset] ^= 0x01;
    await openBytes(tampered, 'tampered.pdf');
    const tamperedResult = await page.evaluate(async () => window.__verifyFirstSignature());
    check('签署字节被改动后验证失败', tamperedResult?.valid === false && tamperedResult?.supported === true,
      `${tamperedResult?.supported} / ${tamperedResult?.message}`);
  } else {
    check('篡改测试需要有效 ByteRange', false, JSON.stringify(range));
  }

  const unsupported = Buffer.from(bytes);
  const detached = 'adbe.pkcs7.detached';
  const legacy = 'adbe.x509.rsa_sha1 ';
  const unsupportedText = unsupported.toString('latin1');
  if (detached.length === legacy.length && unsupportedText.includes(detached)) {
    unsupported.write(unsupportedText.replace(detached, legacy), 0, 'latin1');
    await openBytes(unsupported, 'legacy-filter.pdf');
    const result = await page.evaluate(async () => window.__verifyFirstSignature());
    check('非 detached/不支持格式明确标记为未支持', result?.valid === false && result?.supported === false,
      `${result?.supported} / ${result?.message}`);
  } else {
    check('SubFilter 改写样本可用', false, 'detached marker length mismatch or missing');
  }
  check('无未捕获页面/控制台错误', errors.length === 0, errors.slice(0, 4).join(' | '));
} catch (error) {
  failed++;
  console.error(error);
} finally {
  await browser.close();
}
console.log(`\n=== 结果: ${passed} 通过 / ${failed} 失败 ===`);
process.exit(failed === 0 ? 0 : 1);
