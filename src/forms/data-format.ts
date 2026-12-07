/**
 * XFDF and conventional AcroForm FDF data exchange.
 *
 * This handles name/value pairs for text, choice and button fields. It does not
 * execute JavaScript, import signatures, or reproduce rich-text appearances.
 */
import { ByteCursor, parseValue, decodeText, type PdfValue } from '../pdf/syntax.js';

export function encodeXfdf(values: Record<string, unknown>, fileName = ''): string {
  const fields = Object.entries(values).map(([name, value]) => {
    const valuesForField = Array.isArray(value) ? value : [value];
    const entries = valuesForField.map((item) => {
      if (typeof item === 'boolean') {
        return item ? '<value>Yes</value>' : '<value>Off</value>';
      }
      return `<value>${escapeXml(stringValue(item))}</value>`;
    }).join('');
    return `      <field name="${escapeXml(name)}">${entries}</field>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n` +
    `  <f href="${escapeXml(fileName)}"/>\n  <fields>\n${fields}\n  </fields>\n</xfdf>\n`;
}

export function decodeXfdf(xml: string): Record<string, unknown> {
  if (!/<xfdf\b/i.test(xml)) throw new Error('不是有效的 XFDF 文件');
  const fields: Record<string, unknown> = {};
  const fieldPattern = /<field\b([^>]*)>([\s\S]*?)<\/field\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = fieldPattern.exec(xml)) !== null) {
    const attrs = match[1] ?? '';
    const name = decodeXml(attr(attrs, 'name'));
    if (!name) continue;
    const body = match[2] ?? '';
    const values = [...body.matchAll(/<value\b[^>]*>([\s\S]*?)<\/value\s*>/gi)]
      .map((entry) => decodeXml(stripXml(entry[1] ?? '')));
    if (values.length === 0) continue;
    fields[name] = values.length > 1 ? values : values[0];
  }
  return fields;
}

export function encodeFdf(values: Record<string, unknown>): Uint8Array {
  let body = '%FDF-1.2\n%\xE2\xE3\xCF\xD3\n';
  const offsets = new Map<number, number>();
  const add = (number: number, text: string): void => {
    offsets.set(number, byteLength(body));
    body += `${number} 0 obj\n${text}\nendobj\n`;
  };

  const fieldRefs: number[] = [];
  let next = 3;
  for (const [name, value] of Object.entries(values)) {
    const number = next++;
    fieldRefs.push(number);
    const valuesForField = Array.isArray(value) ? value : [value];
    const pdfValues = valuesForField.map((item) => {
      if (typeof item === 'boolean') return item ? '/Yes' : '/Off';
      return `<${hexUtf16(stringValue(item))}>`;
    });
    const valueText = pdfValues.length > 1 ? `[${pdfValues.join(' ')}]` : (pdfValues[0] ?? '<>');
    add(number, `<< /T <${hexUtf16(name)}> /V ${valueText} >>`);
  }
  add(1, `<< /FDF << /Fields [${fieldRefs.map((number) => `${number} 0 R`).join(' ')}] >> >>`);
  add(2, '<< /Type /Catalog /FDF 1 0 R >>');

  const xrefOffset = byteLength(body);
  const size = next;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let number = 1; number < size; number++) {
    const offset = offsets.get(number);
    xref += offset === undefined
      ? '0000000000 65535 f \n'
      : `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  body += `${xref}trailer\n<< /Size ${size} /Root 2 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return latin1(body);
}

/** Reads conventional non-compressed FDF field dictionaries. */
export function decodeFdf(bytes: Uint8Array): Record<string, unknown> {
  const text = bytesToLatin1(bytes.subarray(0, Math.min(bytes.length, 32)));
  if (!text.startsWith('%FDF-')) throw new Error('不是有效的 FDF 文件');
  const out: Record<string, unknown> = {};
  const cursor = new ByteCursor(bytes);
  while (cursor.pos < bytes.length) {
    const match = /(\d+)\s+(\d+)\s+obj/.exec(bytesToLatin1(bytes.subarray(cursor.pos, Math.min(bytes.length, cursor.pos + 64))));
    if (!match) {
      cursor.pos++;
      continue;
    }
    const start = cursor.pos + match.index + match[0].length;
    cursor.pos = start;
    const value = parseValue(cursor, bytes.length);
    const dict = value.kind === 'stream' ? value.dict : value.kind === 'dict' ? value : null;
    if (dict?.value.has('T') && dict.value.has('V')) {
      const name = pdfText(dict.value.get('T'));
      const raw = dict.value.get('V');
      const converted = fdfValue(raw);
      if (name) out[name] = converted;
    }
    if (cursor.pos <= start) cursor.pos = start + 1;
  }
  return out;
}

function fdfValue(value: PdfValue | undefined): unknown {
  if (!value) return '';
  if (value.kind === 'string') return pdfText(value);
  if (value.kind === 'name') return value.value === 'Off' ? false : value.value;
  if (value.kind === 'bool') return value.value;
  if (value.kind === 'number') return value.value;
  if (value.kind === 'array') return value.value.map(fdfValue);
  if (value.kind === 'ref') return '';
  return '';
}

function pdfText(value: PdfValue | undefined): string {
  return value?.kind === 'string' ? decodeText(value.bytes) : '';
}

function stringValue(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'Off';
  return String(value);
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[ch]!);
}

function decodeXml(value: string): string {
  return value.replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, entity: string) => ({
      amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
    })[entity] ?? `&${entity};`);
}

function attr(text: string, name: string): string {
  const match = new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i').exec(text);
  return match?.[2] ?? '';
}

function stripXml(value: string): string {
  return value.replace(/<[^>]*>/g, '');
}

function hexUtf16(value: string): string {
  let hex = 'feff';
  for (let i = 0; i < value.length; i++) hex += value.charCodeAt(i).toString(16).padStart(4, '0');
  return hex;
}

function byteLength(text: string): number {
  let length = 0;
  for (let i = 0; i < text.length; i++) length += text.charCodeAt(i) <= 0xff ? 1 : 2;
  return length;
}

function latin1(text: string): Uint8Array {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 0xff);
}

function bytesToLatin1(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return out;
}
