// Minimal two-layer PDF for optional-content UI and persistence tests.
// Usage: node tools/make-layers-fixture.mjs [output.pdf]
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const output = resolve(process.argv[2] ?? 'public/fixtures/layers.pdf');
const objects = new Map();
objects.set(1, '<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [4 0 R 5 0 R] /D << /ON [4 0 R 5 0 R] /Order [4 0 R 5 0 R] >> >> >>');
objects.set(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
objects.set(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 9 0 R >> /Properties << /Oc1 4 0 R /Oc2 5 0 R >> >> /Contents [6 0 R 7 0 R] >>');
objects.set(4, '<< /Type /OCG /Name (Red layer) >>');
objects.set(5, '<< /Type /OCG /Name (Blue layer) >>');
const red = 'BT /F1 18 Tf 30 150 Td /Oc1 BDC 1 0 0 rg (RED VISIBLE) Tj EMC ET\n';
const blue = 'BT /F1 18 Tf 30 100 Td /Oc2 BDC 0 0 1 rg (BLUE VISIBLE) Tj EMC ET\n';
objects.set(6, `<< /Length ${Buffer.byteLength(red)} >>\nstream\n${red}endstream`);
objects.set(7, `<< /Length ${Buffer.byteLength(blue)} >>\nstream\n${blue}endstream`);
objects.set(8, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
// The page refers to F1 as 9 0 R; keep object 8 unused and make 9 the font.
objects.set(9, objects.get(8));
objects.delete(8);

let pdf = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
const offsets = [0];
for (const [number, body] of [...objects.entries()].sort((a, b) => a[0] - b[0])) {
  offsets[number] = Buffer.byteLength(pdf, 'latin1');
  pdf += `${number} 0 obj\n${body}\nendobj\n`;
}
const xrefOffset = Buffer.byteLength(pdf, 'latin1');
const size = Math.max(...objects.keys()) + 1;
pdf += `xref\n0 ${size}\n0000000000 65535 f \n`;
for (let number = 1; number < size; number++) {
  pdf += `${String(offsets[number] ?? 0).padStart(10, '0')} ${offsets[number] ? '00000 n' : '65535 f'} \n`;
}
pdf += `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
writeFileSync(output, Buffer.from(pdf, 'latin1'));
console.log(output);
