/**
 * Document-level embedded files (/Names /EmbeddedFiles).
 *
 * The existing name tree is flattened to one /Kids-less /Names array. That is valid for
 * the modest attachment counts handled here, and avoids preserving stale entries after
 * a deletion. File attachment *annotations* on pages are deliberately left untouched.
 */
import { PdfDocument } from './document.js';
import {
  array, dict, hexText, name, num, ref, serializeValue,
  type PdfDict, type PdfValue,
} from './syntax.js';

export interface EmbeddedFileInput {
  name: string;
  description?: string;
  bytes: Uint8Array;
  mime?: string;
}

export interface AttachmentUpdate {
  /** Complete desired document-level attachment set. */
  files: EmbeddedFileInput[];
}

export async function writeAttachments(original: Uint8Array, update: AttachmentUpdate): Promise<Uint8Array> {
  const doc = await PdfDocument.parse(original);
  if (doc.encrypted) throw new Error('这个 PDF 是加密的，无法修改附件');
  const root = await doc.dict(doc.rootRef);
  if (!root) throw new Error('文件没有 /Root');

  let next = doc.size;
  const allocate = (): number => next++;
  const appended: Array<{ num: number; text?: string; bytes?: Uint8Array }> = [];

  // A name tree has unique keys. If a caller adds the same filename again, the
  // newest bytes replace the old filespec rather than creating two equal keys.
  const byName = new Map<string, EmbeddedFileInput>();
  for (const file of update.files) {
    const safeName = file.name.replace(/[\x00-\x1f]/g, '_').slice(0, 255) || 'attachment.bin';
    byName.set(safeName, { ...file, name: safeName });
  }
  const files = [...byName.values()].sort((a, b) => {
    const aa = hexText(a.name).bytes;
    const bb = hexText(b.name).bytes;
    for (let i = 0; i < Math.min(aa.length, bb.length); i++) {
      if (aa[i] !== bb[i]) return aa[i]! - bb[i]!;
    }
    return aa.length - bb.length;
  });

  const names: PdfValue[] = [];
  for (const file of files) {
    const safeName = file.name;
    const streamNumber = allocate();
    const specNumber = allocate();
    const stream = dict({
      Type: name('EmbeddedFile'),
      Subtype: name(mimeName(file.mime)),
      Length: num(file.bytes.length),
      Params: dict({ Size: num(file.bytes.length) }),
    });
    appended.push({ num: streamNumber, bytes: streamObjectBytes(streamNumber, stream, file.bytes) });
    const specEntries: Record<string, PdfValue> = {
      Type: name('Filespec'),
      F: hexText(safeName),
      UF: hexText(safeName),
      EF: dict({ F: ref(streamNumber, 0), UF: ref(streamNumber, 0) }),
    };
    if (file.description) specEntries['Desc'] = hexText(file.description.slice(0, 2000));
    appended.push({ num: specNumber, text: serializeValue(dict(specEntries)) });
    names.push(hexText(safeName), ref(specNumber, 0));
  }

  const treeNumber = allocate();
  appended.push({
    num: treeNumber,
    text: serializeValue(dict({ Names: array(names) })),
  });

  const catalogNumber = doc.rootRef?.kind === 'ref' ? doc.rootRef.num : allocate();
  const catalogGeneration = doc.rootRef?.kind === 'ref' ? doc.rootRef.gen : 0;
  const catalogEntries = new Map(root.value);
  const namesDict = await doc.dict(catalogEntries.get('Names'));
  const namesEntries = new Map(namesDict?.value ?? []);
  namesEntries.set('EmbeddedFiles', ref(treeNumber, 0));
  catalogEntries.set('Names', { kind: 'dict', value: namesEntries });
  const catalog: PdfDict = { kind: 'dict', value: catalogEntries };

  const chunks: string[] = [];
  let offset = original.length;
  // Keep this separate from `chunks`: the array also holds object text, and taking
  // its first entry as the prefix after serialising objects would shift every text
  // object (and duplicate the xref/trailer) when the source already ends in LF.
  const needsBreak = original.length > 0 && original[original.length - 1] !== 0x0a;
  const prefix = needsBreak ? '\n' : '';
  if (needsBreak) offset++;
  const xref = new Map<number, number>();
  for (const object of appended) {
    xref.set(object.num, offset);
    if (object.bytes) offset += object.bytes.length;
    else {
      const text = `${object.num} 0 obj\n${object.text ?? ''}\nendobj\n`;
      chunks.push(text);
      offset += text.length;
    }
  }
  xref.set(catalogNumber, offset);
  const catalogText = `${catalogNumber} ${catalogGeneration} obj\n${serializeValue(catalog)}\nendobj\n`;
  chunks.push(catalogText);
  offset += catalogText.length;

  const xrefOffset = offset;
  const xrefLines = ['xref\n0 1\n0000000000 65535 f \n'];
  const numbers = [...xref.keys()].sort((a, b) => a - b);
  let index = 0;
  while (index < numbers.length) {
    const start = numbers[index]!;
    let end = index;
    while (end + 1 < numbers.length && numbers[end + 1] === numbers[end]! + 1) end++;
    const count = end - index + 1;
    xrefLines.push(`${start} ${count}\n`);
    for (let i = index; i <= end; i++) {
      xrefLines.push(`${String(xref.get(numbers[i]!)).padStart(10, '0')} ${String(numbers[i] === catalogNumber ? catalogGeneration : 0).padStart(5, '0')} n \n`);
    }
    index = end + 1;
  }
  const trailerEntries: Record<string, PdfValue> = {
    Size: num(next),
    Root: ref(catalogNumber, catalogGeneration),
    Prev: num(doc.startxref),
  };
  const id = doc.trailer.get('ID');
  if (id) trailerEntries['ID'] = id;
  const info = doc.trailer.get('Info');
  if (info) trailerEntries['Info'] = info;
  const trailer = `trailer\n${serializeValue(dict(trailerEntries))}\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xrefLines.join(''), trailer);

  // Keep binary and text objects in their original order.
  const ordered: Uint8Array[] = [original, latin1(prefix)];
  let textIndex = 0;
  for (const object of appended) {
    if (object.bytes) ordered.push(object.bytes);
    else ordered.push(latin1(chunks[textIndex++] ?? ''));
  }
  while (textIndex < chunks.length) ordered.push(latin1(chunks[textIndex++] ?? ''));
  return concat(ordered);
}

function mimeName(mime = 'application/octet-stream'): string {
  // `serializeValue(name(...))` escapes the slash as `#2F`; pre-escaping here would
  // turn the number sign itself into `#23` and produce `/text#232Fplain`.
  return /^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/.test(mime) ? mime : 'application/octet-stream';
}

function streamObjectBytes(number: number, stream: PdfDict, bytes: Uint8Array): Uint8Array {
  const header = `${number} 0 obj\n${serializeValue(stream)}\nstream\n`;
  return concat([latin1(header), bytes, latin1('\nendstream\nendobj\n')]);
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
