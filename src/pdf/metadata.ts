/**
 * Document information dictionary (/Info) updates.
 *
 * The existing trailer's /Info is replaced by one updated indirect object; all
 * unmodelled entries are copied. An absent /Info is appended and referenced by
 * a new trailer. XMP metadata is deliberately left untouched: changing only the
 * legacy dictionary must not claim to synchronise an XMP packet.
 */
import { PdfDocument } from './document.js';
import {
  dict, hexText, num, ref, serializeValue, type PdfValue,
} from './syntax.js';

export interface DocumentMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

export async function readMetadata(original: Uint8Array): Promise<DocumentMetadata> {
  const doc = await PdfDocument.parse(original);
  const info = await doc.dict(doc.trailer.get('Info'));
  const text = (key: string): string => {
    const value = info?.value.get(key);
    if (!value || value.kind !== 'string') return '';
    return decodeText(value.bytes);
  };
  return {
    title: text('Title'),
    author: text('Author'),
    subject: text('Subject'),
    keywords: text('Keywords'),
  };
}

function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i]! << 8) | bytes[i + 1]!);
    }
    return out;
  }
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return out;
}

export async function writeMetadata(original: Uint8Array, patch: DocumentMetadata): Promise<Uint8Array> {
  const doc = await PdfDocument.parse(original);
  if (doc.encrypted) throw new Error('这个 PDF 是加密的，无法修改文档属性');
  const previous = await doc.dict(doc.trailer.get('Info'));
  const entries = new Map<string, PdfValue>(previous?.value ?? []);
  const values: Record<keyof DocumentMetadata, string> = {
    title: patch.title,
    author: patch.author,
    subject: patch.subject,
    keywords: patch.keywords,
  };
  const keys: Record<keyof DocumentMetadata, string> = {
    title: 'Title',
    author: 'Author',
    subject: 'Subject',
    keywords: 'Keywords',
  };
  for (const field of Object.keys(values) as Array<keyof DocumentMetadata>) {
    const value = values[field].slice(0, 4000);
    if (value.trim() === '') entries.delete(keys[field]);
    else entries.set(keys[field], hexText(value));
  }

  const existing = doc.trailer.get('Info');
  const infoNumber = existing?.kind === 'ref' ? existing.num : doc.size;
  const infoGeneration = existing?.kind === 'ref' ? existing.gen : 0;
  const body = `${infoNumber} ${infoGeneration} obj\n${serializeValue({ kind: 'dict', value: entries })}\nendobj\n`;
  const prefix = original.length > 0 && original[original.length - 1] !== 0x0a ? '\n' : '';
  const bodyOffset = original.length + prefix.length;
  const xrefOffset = bodyOffset + byteLength(body);

  const trailerEntries: Record<string, PdfValue> = {
    Size: num(Math.max(doc.size, infoNumber + 1)),
    Root: doc.rootRef ?? ref(1, 0),
    Prev: num(doc.startxref),
    Info: ref(infoNumber, infoGeneration),
  };
  const id = doc.trailer.get('ID');
  if (id) trailerEntries['ID'] = id;
  const xref = [
    'xref\n0 1\n0000000000 65535 f \n',
    `${infoNumber} 1\n${String(bodyOffset).padStart(10, '0')} ${String(infoGeneration).padStart(5, '0')} n \n`,
  ].join('');
  const trailer = `trailer\n${serializeValue(dict(trailerEntries))}\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return concat([original, latin1(prefix + body + xref + trailer)]);
}

function byteLength(text: string): number {
  let length = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    length += code <= 0xff ? 1 : 2;
  }
  return length;
}

function latin1(text: string): Uint8Array {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 0xff);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}
