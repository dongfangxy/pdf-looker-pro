// Creates an image-only PDF for OCR tests using a browser-rendered JPEG.
//   node tools/make-ocr-fixture.mjs [baseUrl] [output.pdf]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4173';
const OUT = process.argv[3] ?? 'public/fixtures/ocr-scan.pdf';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
const jpeg = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 700;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111111';
  ctx.font = '52px Arial';
  ctx.fillText('OCR VERIFICATION 2026', 80, 170);
  ctx.font = '34px Arial';
  ctx.fillText('The quick brown fox jumps over the lazy dog.', 80, 270);
  ctx.fillText('PDF Looker Pro offline text recognition.', 80, 340);
  ctx.fillText('Page one: 1234567890', 80, 410);
  return canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
});
await browser.close();

const image = Buffer.from(jpeg, 'base64');
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 700 350] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>',
  null,
  `<< /Type /XObject /Subtype /Image /Width 1400 /Height 700 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`,
];
const content = 'q\n700 0 0 350 0 0 cm\n/Im0 Do\nQ';
objects[3] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
let pdf = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
const offsets = [0];
for (let i = 1; i <= 5; i++) {
  offsets[i] = Buffer.byteLength(pdf, 'latin1');
  pdf += `${i} 0 obj\n${objects[i - 1]}`;
  if (i === 5) pdf += image.toString('latin1') + '\nendstream';
  pdf += '\nendobj\n';
}
const xref = Buffer.byteLength(pdf, 'latin1');
pdf += 'xref\n0 6\n0000000000 65535 f \n';
for (let i = 1; i <= 5; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync(OUT, Buffer.from(pdf, 'latin1'));
console.log(`${OUT} (${image.length} byte JPEG)`);
