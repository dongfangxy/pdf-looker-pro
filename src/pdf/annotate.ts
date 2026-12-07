/**
 * Writing annotations into the PDF itself.
 *
 * The file is updated *incrementally*: new objects are appended, the page dictionaries
 * that gained annotations are rewritten, and a fresh cross-reference section with a
 * `/Prev` pointer to the previous one is added at the end. The original bytes are never
 * touched, so the operation is reversible by truncating the file, and a reader that does
 * not understand the new section still sees a valid document.
 *
 * Alongside the standard keys — so that other readers show the annotations — each object
 * carries a private `/PLP` entry holding the exact kind, stroke and text size. Standard
 * viewers ignore it; this application uses it to restore its own state without loss.
 */
import type { AnnotKind, AnnotPoint, AnnotRect, PageEditKind } from '../annotations/model.js';
import { loadAnnotationFont } from './truetype.js';
import { buildToUnicode, buildWidths, freeTextAppearance } from './annotation-font.js';
import { PdfDocument, type PageRecord } from './document.js';
import {
  array,
  dict,
  formatNumber,
  hexText,
  literal,
  name,
  num,
  ref,
  serializeValue,
  type PdfDict,
  type PdfRef,
  type PdfValue,
} from './syntax.js';

export interface PdfAnnotationInput {
  kind: AnnotKind;
  pageEdit?: PageEditKind | undefined;
  /** `#rrggbb`. */
  color: string;
  /** Bounding box in display page space: origin top-left, y down, unrotated. */
  rect?: AnnotRect | undefined;
  /** One entry per text-markup line, for highlights and the like. */
  rects?: AnnotRect[] | undefined;
  strokes?: AnnotPoint[][] | undefined;
  note?: string | undefined;
  fontSize?: number | undefined;
  strokeWidth?: number | undefined;
  strokeDash?: boolean | undefined;
  /** Name written as the annotation's author, into `/T`. */
  author?: string | undefined;
  /** Standard stamp name, written as `/Name`. */
  stampName?: string | undefined;
  /** JPEG image for an `image-stamp`, with pixel dimensions. */
  image?: { bytes: Uint8Array; width: number; height: number } | undefined;
  /** Replies in the annotation's thread, written as `/IRT` text annotations. */
  replies?: Array<{ author: string; text: string }> | undefined;
}

export interface WriteResult {
  bytes: Uint8Array;
  annotationsWritten: number;
  pagesTouched: number;
  /** Object numbers this write produced, by one-based page number. */
  writtenByPage: Map<number, number[]>;
}

const TEXT_KINDS: ReadonlySet<AnnotKind> = new Set<AnnotKind>(['textbox', 'callout']);

/** Converts `#rrggbb` to the 0..1 triple PDF wants. */
function toRgb(color: string): [number, number, number] {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return [0, 0, 0];
  const value = Number.parseInt(match[1]!, 16);
  return [((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255];
}

/**
 * Maps display page space onto PDF user space.
 *
 * Annotations are stored with the origin at the top-left and y increasing downwards,
 * which is what the overlay needs. PDF user space puts the origin at the bottom-left, so
 * y is mirrored about the media box.
 */
class PageMapper {
  constructor(private readonly box: [number, number, number, number]) {}

  private get x0(): number {
    return this.box[0];
  }

  private get y1(): number {
    return this.box[3];
  }

  point(p: AnnotPoint): [number, number] {
    return [this.x0 + p.x, this.y1 - p.y];
  }

  /** Returns `[x1, y1, x2, y2]` with the corners in ascending order, as the spec requires. */
  rect(r: AnnotRect): [number, number, number, number] {
    const x1 = this.x0 + r.x;
    const x2 = this.x0 + r.x + r.w;
    const y1 = this.y1 - r.y - r.h;
    const y2 = this.y1 - r.y;
    return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
  }

  /**
   * A text-markup box as a `/QuadPoints` entry.
   *
   * The order is fixed by the specification: upper-left, upper-right, lower-left,
   * lower-right.
   */
  quad(r: AnnotRect): number[] {
    const [x1, y1, x2, y2] = this.rect(r);
    return [x1, y2, x2, y2, x1, y1, x2, y1];
  }
}

function boundsOf(input: PdfAnnotationInput): AnnotRect {
  if (input.rect) return input.rect;
  if (input.rects && input.rects.length > 0) {
    const xs = input.rects.map((r) => r.x);
    const ys = input.rects.map((r) => r.y);
    const x2 = input.rects.map((r) => r.x + r.w);
    const y2 = input.rects.map((r) => r.y + r.h);
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...x2) - Math.min(...xs),
      h: Math.max(...y2) - Math.min(...ys),
    };
  }
  const points = (input.strokes ?? []).flat();
  if (points.length > 0) {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
    };
  }
  return { x: 0, y: 0, w: 1, h: 1 };
}

/** Which PDF annotation subtype, and which additional entries, a kind maps to. */
function subtypeFor(kind: AnnotKind): string {
  switch (kind) {
    case 'highlight': return 'Highlight';
    case 'underline': return 'Underline';
    // PDF has no replace-text annotation type. A strikeout carrying the substitute in
    // /Contents is what the format offers, and every reader shows the strike.
    case 'replace':
    case 'strikeout': return 'StrikeOut';
    case 'ink': return 'Ink';
    case 'note': return 'Text';
    case 'rect': return 'Square';
    case 'ellipse': return 'Circle';
    case 'arrow': return 'Line';
    case 'textbox':
    case 'callout': return 'FreeText';
    case 'measure-distance': return 'Line';
    case 'measure-perimeter': return 'PolyLine';
    case 'measure-area':
    case 'measure-free-area':
    case 'polygon':
    case 'cloud': return 'Polygon';
    case 'polyline':
    case 'measure-free-perimeter': return 'PolyLine';
    case 'stamp':
    case 'image-stamp': return 'Stamp';
  }
}

/**
 * A reply, as a `/Text` annotation tied to its parent.
 *
 * Positioned on the parent's top-left corner: the geometry of a reply is not what
 * anyone reads, but a reader that draws the icon needs somewhere to put it.
 */
function buildReply(
  reply: { author: string; text: string },
  parent: PdfAnnotationInput,
  mapper: PageMapper,
  pageRef: PdfValue,
  parentNumber: number,
): PdfDict {
  const base = boundsOf(parent);
  const [x1, y1] = mapper.rect({ x: base.x, y: base.y, w: 0, h: 0 });
  const entries: Record<string, PdfValue> = {
    Type: name('Annot'),
    Subtype: name('Text'),
    Rect: array([num(x1), num(y1 - 20), num(x1 + 20), num(y1)]),
    Contents: hexText(reply.text),
    IRT: ref(parentNumber, 0),
    P: pageRef,
    F: num(4),
  };
  if (reply.author.trim() !== '') entries['T'] = hexText(reply.author.trim());
  return dict(entries);
}

function buildAnnotation(
  input: PdfAnnotationInput,
  mapper: PageMapper,
  pageRef: PdfValue,
  fontRef: PdfValue | null,
  unicodeFontRef: PdfValue | null = null,
): PdfDict {
  const entries: Record<string, PdfValue> = {};
  const rgb = toRgb(input.color);
  const box = boundsOf(input);

  entries['Type'] = name('Annot');
  entries['Subtype'] = name(subtypeFor(input.kind));

  // `/Name` is what makes a stamp a stamp to another reader, rather than a rectangle
  // that happens to have words in it.
  if (input.kind === 'stamp' && input.stampName) {
    entries['Name'] = name(input.stampName);
  }

  // The title is what every reader shows as the annotation's author. Omitted when the
  // reader has not set a name, rather than writing a placeholder nobody chose.
  if (input.author && input.author.trim() !== '') {
    entries['T'] = hexText(input.author.trim());
  }
  entries['Rect'] = array(mapper.rect(box).map((v) => num(v)));
  entries['P'] = pageRef;
  entries['F'] = num(4); // Print
  entries['C'] = array(rgb.map((v) => num(v)));
  entries['M'] = hexText(pdfDate(new Date()));

  const width = input.strokeWidth ?? 1.5;
  entries['Border'] = array([num(0), num(0), num(width)]);
  entries['BS'] = dict({
    W: num(width),
    S: name(input.strokeDash === true ? 'D' : 'S'),
  });

  if (input.note !== undefined && input.note.length > 0) {
    entries['Contents'] = hexText(input.note);
  }

  switch (input.kind) {
    case 'highlight':
    case 'underline':
    case 'strikeout': {
      const rects = input.rects ?? [box];
      entries['QuadPoints'] = array(rects.flatMap((r) => mapper.quad(r).map((v) => num(v))));
      if (input.kind === 'highlight') {
        entries['CA'] = num(0.38);
      }
      break;
    }
    case 'ink': {
      const lists = (input.strokes ?? []).map((stroke) =>
        array(stroke.flatMap((p) => mapper.point(p).map((v) => num(v)))),
      );
      entries['InkList'] = array(lists);
      break;
    }
    case 'note': {
      entries['Name'] = name('Note');
      break;
    }
    case 'arrow': {
      const stroke = input.strokes?.[0] ?? [];
      const from = mapper.point(stroke[0] ?? { x: box.x, y: box.y });
      const to = mapper.point(stroke[1] ?? { x: box.x + box.w, y: box.y + box.h });
      entries['L'] = array([...from, ...to].map((v) => num(v)));
      entries['LE'] = array([name('None'), name('ClosedArrow')]);
      break;
    }
    case 'measure-distance': {
      const stroke = input.strokes?.[0] ?? [];
      const from = mapper.point(stroke[0] ?? { x: box.x, y: box.y });
      const to = mapper.point(stroke[1] ?? { x: box.x + box.w, y: box.y + box.h });
      entries['L'] = array([...from, ...to].map((v) => num(v)));
      entries['IT'] = name('LineDimension');
      entries['Measure'] = measureDict();
      break;
    }
    case 'measure-perimeter':
    case 'measure-area': {
      const stroke = input.strokes?.[0] ?? [];
      entries['Vertices'] = array(stroke.flatMap((p) => mapper.point(p).map((v) => num(v))));
      entries['IT'] = name('PolygonDimension');
      entries['Measure'] = measureDict();
      break;
    }
    case 'measure-free-area':
    case 'measure-free-perimeter': {
      const stroke = input.strokes?.[0] ?? [];
      entries['Vertices'] = array(stroke.flatMap((p) => mapper.point(p).map((v) => num(v))));
      entries['IT'] = name(input.kind === 'measure-free-area' ? 'PolygonDimension' : 'PolyLineDimension');
      entries['Measure'] = measureDict();
      break;
    }
    case 'polygon':
    case 'polyline':
    case 'cloud': {
      const stroke = input.strokes?.[0] ?? [];
      entries['Vertices'] = array(stroke.flatMap((p) => mapper.point(p).map((v) => num(v))));
      // `/IT` distinguishes a plain markup polygon from a measurement in readers
      // that do not understand the private `/PLP` entry.
      if (input.kind === 'cloud') {
        entries['IT'] = name('PolygonCloud');
        // Standard cloud style: /BE describes the effect while /BS stays solid.
        entries['BE'] = dict({ S: name('C'), I: num(1) });
      }
      break;
    }
    case 'rect':
      if (input.pageEdit === 'cover') {
        entries['IC'] = array([num(1), num(1), num(1)]);
        entries['CA'] = num(1);
        entries['Border'] = array([num(0), num(0), num(0)]);
      }
      break;
    case 'textbox':
    case 'callout': {
      const size = input.fontSize ?? 12;
      // `/DA` names the font declared in the AcroForm's default resources.
      entries['DA'] = hexText(`/Helv ${formatNumber(size)} Tf 0 0 0 rg`);
      entries['Q'] = num(0);
      if (input.kind === 'callout') {
        entries['IT'] = name('FreeTextCallout');
        // A short leader from the box towards the lower right, so readers that draw it
        // have something sensible to draw.
        const [x1, y1] = mapper.rect(box);
        entries['CL'] = array([num(x1), num(y1), num(x1 - 18), num(y1 - 18)]);
      }
      if (fontRef || (input.pageEdit === 'text' && unicodeFontRef)) {
        const fonts = new Map<string, PdfValue>();
        if (fontRef) fonts.set('Helv', fontRef);
        if (input.pageEdit === 'text' && unicodeFontRef) fonts.set('PLPUF', unicodeFontRef);
        entries['DR'] = dict({ Font: dict(Object.fromEntries([...fonts].map(([key, value]) => [key, value]))) });
      }
      if (input.pageEdit === 'text') {
        entries['DA'] = hexText(`/PLPUF ${formatNumber(size)} Tf 0 0 0 rg`);
      }
      break;
    }
  }

  // The private entry that lets this application restore its own state exactly.
  const privateEntries: Record<string, PdfValue> = {
    V: num(1),
    K: name(input.kind),
  };
  if (input.strokeWidth !== undefined) privateEntries['W'] = num(input.strokeWidth);
  if (input.strokeDash !== undefined) privateEntries['D'] = { kind: 'bool', value: input.strokeDash };
  if (input.fontSize !== undefined) privateEntries['F'] = num(input.fontSize);
  if (input.image) privateEntries['IW'] = num(input.image.width);
  if (input.image) privateEntries['IH'] = num(input.image.height);
  if (input.pageEdit) privateEntries['PE'] = name(input.pageEdit);
  entries['PLP'] = dict(privateEntries);

  return dict(entries);
}

/** A minimal but structurally valid `/Measure` for a linear dimension. */
function measureDict(): PdfDict {
  return dict({
    Type: name('Measure'),
    Subtype: name('RL'),
    // One unit of default user space is one point; the ratio states that in millimetres.
    R: hexText('1 mm'),
    X: array([
      dict({
        Type: name('NumberFormat'),
        F: hexText('D'),
        C: num(0.3527778),
      }),
    ]),
  });
}

/** `D:YYYYMMDDHHmmSSOHH'mm'`, the date format PDF annotation dictionaries use. */
function pdfDate(date: Date): string {
  const pad = (value: number, width = 2): string => String(value).padStart(width, '0');
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return (
    `D:${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}'${pad(abs % 60)}'`
  );
}

// ------------------------------------------------------------------ dictionary text

/** Finds a top-level dictionary key, ignoring occurrences inside strings. */
function findDictKey(body: string, key: string): number {
  const needle = `/${key}`;
  let depth = 0;
  let index = 0;
  while (index < body.length) {
    const ch = body[index]!;
    if (ch === '(') {
      // Skip a literal string, honouring escapes.
      let nesting = 1;
      index++;
      while (index < body.length && nesting > 0) {
        if (body[index] === '\\') index += 2;
        else if (body[index] === '(') { nesting++; index++; }
        else if (body[index] === ')') { nesting--; index++; }
        else index++;
      }
      continue;
    }
    if (ch === '<' && body[index + 1] === '<') { depth++; index += 2; continue; }
    if (ch === '>' && body[index + 1] === '>') { depth--; index += 2; continue; }
    if (ch === '/' && depth === 1 && body.startsWith(needle, index)) {
      const after = body[index + needle.length];
      if (after === undefined || /[\s/<>[\]()]/.test(after)) return index;
    }
    index++;
  }
  return -1;
}

/** Advances past one PDF value, so a dictionary entry can be replaced wholesale. */
function skipValue(body: string, start: number): number {
  let index = start;
  const skipWs = (): void => {
    while (index < body.length && /\s/.test(body[index]!)) index++;
  };
  skipWs();
  if (index >= body.length) return index;

  const ch = body[index]!;
  if (ch === '<' && body[index + 1] === '<') {
    let depth = 0;
    while (index < body.length) {
      if (body[index] === '<' && body[index + 1] === '<') { depth++; index += 2; continue; }
      if (body[index] === '>' && body[index + 1] === '>') {
        depth--;
        index += 2;
        if (depth === 0) return index;
        continue;
      }
      if (body[index] === '(') {
        let nesting = 1;
        index++;
        while (index < body.length && nesting > 0) {
          if (body[index] === '\\') index += 2;
          else if (body[index] === '(') { nesting++; index++; }
          else if (body[index] === ')') { nesting--; index++; }
          else index++;
        }
        continue;
      }
      index++;
    }
    return index;
  }
  if (ch === '[') {
    let depth = 1;
    index++;
    while (index < body.length && depth > 0) {
      if (body[index] === '[') depth++;
      else if (body[index] === ']') depth--;
      index++;
    }
    return index;
  }
  if (ch === '(') {
    let nesting = 1;
    index++;
    while (index < body.length && nesting > 0) {
      if (body[index] === '\\') index += 2;
      else if (body[index] === '(') { nesting++; index++; }
      else if (body[index] === ')') { nesting--; index++; }
      else index++;
    }
    return index;
  }
  if (ch === '/') {
    index++;
    while (index < body.length && !/[\s/<>[\]()]/.test(body[index]!)) index++;
    return index;
  }
  // A number, or a `N G R` reference: consume up to three tokens.
  const before = index;
  const tokens: string[] = [];
  while (tokens.length < 3) {
    skipWs();
    const tokenStart = index;
    while (index < body.length && !/[\s/<>[\]()]/.test(body[index]!)) index++;
    if (index === tokenStart) break;
    tokens.push(body.slice(tokenStart, index));
  }
  if (tokens.length >= 3 && tokens[2] === 'R') return index;
  // Not a reference: stop after the first token.
  index = before;
  skipWs();
  while (index < body.length && !/[\s/<>[\]()]/.test(body[index]!)) index++;
  return index;
}

/** Replaces or inserts a dictionary entry in an object body, preserving everything else. */
export function setDictEntry(body: string, key: string, valueText: string): string {
  const index = findDictKey(body, key);
  if (index >= 0) {
    let valueStart = index + key.length + 1;
    while (valueStart < body.length && /\s/.test(body[valueStart]!)) valueStart++;
    const valueEnd = skipValue(body, valueStart);
    return `${body.slice(0, valueStart)}${valueText} ${body.slice(valueEnd)}`;
  }
  const close = body.lastIndexOf('>>');
  if (close < 0) return body;
  return `${body.slice(0, close)}/Annots ${valueText} ${body.slice(close)}`;
}

// ------------------------------------------------------------------ the update

export interface PageContentEdit {
  operators: string;
  images?: Array<{ name: string; bytes: Uint8Array; width: number; height: number }>;
}

export interface PageAnnotationUpdate {
  /** Zero-based index into the document's pages. */
  pageIndex: number;
  annotations: PdfAnnotationInput[];
  /** Permanent content appended before the updated annotation dictionary. */
  contentEdit?: PageContentEdit;
  /**
   * Object numbers already on this page that the annotations above replace.
   *
   * Whatever these point at is left out of the rebuilt `/Annots`, which is what makes a
   * deletion effective and keeps a repeated save from writing the same mark twice.
   */
  replacedSources?: number[];
}

/**
 * Appends annotations to a PDF and returns the new bytes.
 *
 * Throws rather than producing a damaged file: an encrypted document cannot be written
 * without implementing the security handler, and a document with no resolvable page tree
 * has nowhere to attach annotations.
 */
export async function writeAnnotations(
  original: Uint8Array,
  updates: readonly PageAnnotationUpdate[],
): Promise<WriteResult> {
  const doc = await PdfDocument.parse(original);
  if (doc.encrypted) {
    throw new Error('这个 PDF 是加密的，无法写入批注');
  }
  const pages = await doc.pages();
  if (pages.length === 0) throw new Error('没有找到可写入的页面');
  const root = await doc.dict(doc.rootRef);

  const hasPageWork = updates.some(
    (update) => update.annotations.length > 0 || (update.replacedSources ?? []).length > 0
      || (update.contentEdit?.operators.length ?? 0) > 0,
  );
  if (!hasPageWork) {
    return { bytes: original, annotationsWritten: 0, pagesTouched: 0, writtenByPage: new Map() };
  }

  let nextObjectNumber = doc.size;
  const allocate = (): number => nextObjectNumber++;

  // A font is only needed when text is actually written.
  const needsFont = updates.some((update) => update.annotations.some((a) => TEXT_KINDS.has(a.kind)));
  const fontNumber = needsFont ? allocate() : null;
  const fontRef = fontNumber === null ? null : ref(fontNumber, 0);
  const needsUnicodeFont = updates.some((update) => update.annotations.some((a) => a.pageEdit === 'text'));
  const unicodeFont = needsUnicodeFont ? await loadAnnotationFont() : null;
  const existingUnicodeFont = await findUnicodeFontRef(doc, root);
  const unicodeFontNumber = existingUnicodeFont?.num ?? (unicodeFont ? allocate() : null);
  const unicodeFontRef = unicodeFontNumber === null ? null : ref(unicodeFontNumber, existingUnicodeFont?.gen ?? 0);
  const unicodeGlyphs = new Map<number, number>();

  const appended: Array<{ num: number; text?: string; bytes?: Uint8Array }> = [];
  const touched: Array<{ num: number; gen: number; text: string }> = [];
  const writtenByPage = new Map<number, number[]>();
  let annotationsWritten = 0;

  for (const update of updates) {
    const page = pages[update.pageIndex];
    // A page with no annotations left still has work to do when something was removed:
    // its `/Annots` has to be rebuilt without them.
    const dropped = new Set(update.replacedSources ?? []);
    const contentEdit = update.contentEdit?.operators ? update.contentEdit : null;
    if (!page || (update.annotations.length === 0 && dropped.size === 0 && !contentEdit)) continue;
    const mapper = new PageMapper(page.mediaBox);
    const pageRef = ref(page.num, page.gen);

    const annotNumbers: number[] = [];
    for (const input of update.annotations) {
      const objectNumber = allocate();
      const built = buildAnnotation(input, mapper, pageRef, fontRef, unicodeFontRef);
      if (input.pageEdit === 'text' && input.kind === 'textbox' && unicodeFont && unicodeFontNumber !== null) {
        const width = input.rect?.w ?? 200;
        const height = input.rect?.h ?? 44;
        const appearanceNumber = allocate();
        const appearance = freeTextAppearance(unicodeFont, input.note ?? '', width, height, input.fontSize ?? 16);
        for (const [gid, cp] of appearance.glyphs) unicodeGlyphs.set(gid, cp);
        const appearanceStream = `<< /Type /XObject /Subtype /Form /BBox [0 0 ${formatNumber(width)} ${formatNumber(height)}] `
          + `/Resources << /Font << /PLPUF ${unicodeFontNumber} 0 R >> >> /Length ${byteLength(appearance.operators)} >>\n`
          + `stream\n${appearance.operators}\nendstream`;
        appended.push({ num: appearanceNumber, text: appearanceStream });
        built.value.set('AP', dict({ N: ref(appearanceNumber, 0) }));
      }
      if (input.kind === 'image-stamp' && input.image) {
        const imageNumber = allocate();
        const appearanceNumber = allocate();
        const width = input.rect?.w ?? 100;
        const height = input.rect?.h ?? 100;
        const appearance = dict({
          Type: name('XObject'),
          Subtype: name('Form'),
          BBox: array([num(0), num(0), num(width), num(height)]),
          Resources: dict({ XObject: dict({ Im0: ref(imageNumber, 0) }) }),
          Length: num(0),
        });
        const operators = `q\n${formatNumber(width)} 0 0 ${formatNumber(height)} 0 0 cm\n/Im0 Do\nQ`;
        // Uncompressed appearance content keeps its byte length easy to audit.
        appearance.value.set('Length', num(byteLength(operators)));
        built.value.set('AP', dict({ N: ref(appearanceNumber, 0) }));
        const privateEntry = built.value.get('PLP');
        if (privateEntry?.kind === 'dict') privateEntry.value.set('I', ref(imageNumber, 0));
        appended.push({
          num: imageNumber,
          bytes: imageObjectBytes(imageNumber, input.image),
        });
        appended.push({
          num: appearanceNumber,
          text: `${serializeValue(appearance)}\nstream\n${operators}\nendstream`,
        });
      }
      appended.push({ num: objectNumber, text: serializeValue(built) });
      annotNumbers.push(objectNumber);

      // A reply is its own annotation pointing back at its parent through `/IRT`,
      // which is how every reader shows a thread. Writing the thread into the
      // parent's `/Contents` would look like a reply and read like a monologue.
      for (const reply of input.replies ?? []) {
        if (reply.text.trim() === '') continue;
        const replyNumber = allocate();
        appended.push({
          num: replyNumber,
          text: serializeValue(buildReply(reply, input, mapper, pageRef, objectNumber)),
        });
        annotNumbers.push(replyNumber);
      }
    }

    // Keep annotations this application does not own, drop the ones it is replacing,
    // then add the current set. Appending without dropping is what let a saved
    // annotation duplicate itself on every save, and a deleted one come back.
    const existing = (await collectAnnotRefs(doc, page)).filter(
      (entry) => !(entry.kind === 'ref' && dropped.has(entry.num)),
    );
    const annotsArray = array([...existing, ...annotNumbers.map((n) => ref(n, 0))]);
    const annotsNumber = allocate();
    appended.push({ num: annotsNumber, text: serializeValue(annotsArray) });

    const body = await pageBodyText(doc, page);
    if (body === null) continue;
    let pageBody = setDictEntry(body, 'Annots', `${annotsNumber} 0 R`);

    if (contentEdit) {
      const contentNumber = allocate();
      appended.push({
        num: contentNumber,
        text: `<< /Length ${byteLength(contentEdit.operators)} >>\nstream\n${contentEdit.operators}\nendstream`,
      });
      pageBody = await appendPageContent(doc, page, pageBody, ref(contentNumber, 0));
      const imageResources = new Map<string, number>();
      for (const image of contentEdit.images ?? []) {
        const imageNumber = allocate();
        imageResources.set(image.name, imageNumber);
        appended.push({ num: imageNumber, bytes: imageObjectBytes(imageNumber, image) });
      }
      if (imageResources.size > 0) {
        pageBody = await addPageImageResources(doc, page, pageBody, imageResources);
      }
    }

    touched.push({ num: page.num, gen: page.gen, text: pageBody });
    writtenByPage.set(update.pageIndex + 1, [...annotNumbers]);
    annotationsWritten += update.annotations.length;
  }

  if (touched.length === 0) {
    return { bytes: original, annotationsWritten: 0, pagesTouched: 0, writtenByPage };
  }

  if (fontNumber !== null) {
    appended.push({
      num: fontNumber,
      text: serializeValue(
        dict({
          Type: name('Font'),
          Subtype: name('Type1'),
          BaseFont: name('Helvetica'),
          Encoding: name('WinAnsiEncoding'),
        }),
      ),
    });
  }

  let catalogUpdate: { num: number; gen: number; text: string } | null = null;
  if (unicodeFont && unicodeFontNumber !== null) {
    const cidNumber = existingUnicodeFont ? await findCidFontNumber(doc, existingUnicodeFont) : allocate();
    const descriptorNumber = existingUnicodeFont ? await findFontDescriptorNumber(doc, existingUnicodeFont) : allocate();
    const fontFileNumber = existingUnicodeFont ? await findFontFileNumber(doc, existingUnicodeFont) : allocate();
    const toUnicodeNumber = allocate();
    const widths = buildWidths(unicodeFont, unicodeGlyphs.keys());
    const widthArray = array(widths.flatMap(({ gid, width }) => [num(gid), array([num(width)])]));
    const toUnicode = buildToUnicode(unicodeGlyphs);
    appended.push({
      num: toUnicodeNumber,
      text: `<< /Length ${byteLength(toUnicode)} >>\nstream\n${toUnicode}\nendstream`,
    });
    appended.push({
      num: cidNumber,
      text: serializeValue(dict({
        Type: name('Font'), Subtype: name('CIDFontType2'), BaseFont: name('DroidSansFallback'),
        CIDSystemInfo: dict({ Registry: literal('Adobe'), Ordering: literal('Identity'), Supplement: num(0) }),
        FontDescriptor: ref(descriptorNumber, 0), DW: num(1000), W: widthArray,
        CIDToGIDMap: name('Identity'),
      })),
    });
    if (!existingUnicodeFont) {
      appended.push({
        num: descriptorNumber,
        text: serializeValue(dict({
          Type: name('FontDescriptor'), FontName: name('DroidSansFallback'),
          Flags: num(4), FontBBox: array(unicodeFont.scaledBBox().map(num)),
          ItalicAngle: num(0), Ascent: num(800), Descent: num(-200), CapHeight: num(700),
          StemV: num(80), FontFile2: ref(fontFileNumber, 0),
        })),
      });
      appended.push({ num: fontFileNumber, bytes: fontFile2ObjectBytes(fontFileNumber, unicodeFont.bytes) });
    }
    appended.push({
      num: unicodeFontNumber,
      text: serializeValue(dict({
        Type: name('Font'), Subtype: name('Type0'), BaseFont: name('DroidSansFallback'),
        Encoding: name('Identity-H'), DescendantFonts: array([ref(cidNumber, 0)]),
        ToUnicode: ref(toUnicodeNumber, 0),
      })),
    });
    if (!existingUnicodeFont && root && doc.rootRef?.kind === 'ref') {
      const entries = new Map(root.value);
      entries.set('PLPUnicodeFont', ref(unicodeFontNumber, 0));
      catalogUpdate = { num: doc.rootRef.num, gen: doc.rootRef.gen, text: serializeValue({ kind: 'dict', value: entries }) };
    }
  }

  // ---- serialise the appended section ----
  const chunks: string[] = [];
  let offset = original.length;

  // The original file may not end with a newline; start the addition on its own line.
  const needsBreak = original.length > 0 && original[original.length - 1] !== 0x0a;
  if (needsBreak) {
    chunks.push('\n');
    offset += 1;
  }

  const xrefEntries = new Map<number, number>();
  const xrefGenerations = new Map<number, number>();

  const prefix = chunks.shift() ?? '';
  for (const object of appended) {
    xrefEntries.set(object.num, offset);
    if (object.bytes) {
      offset += object.bytes.length;
    } else {
      const text = `${object.num} 0 obj\n${object.text ?? ''}\nendobj\n`;
      chunks.push(text);
      offset += byteLength(text);
    }
  }
  for (const object of [...touched, ...(catalogUpdate ? [catalogUpdate] : [])]) {
    xrefEntries.set(object.num, offset);
    xrefGenerations.set(object.num, object.gen);
    const text = `${object.num} ${object.gen} obj\n${object.text}\nendobj\n`;
    chunks.push(text);
    offset += byteLength(text);
  }

  const xrefOffset = offset;
  const xrefText = buildXrefTable(xrefEntries, xrefGenerations);
  chunks.push(xrefText);
  offset += byteLength(xrefText);

  const trailer: Record<string, PdfValue> = {
    Size: num(Math.max(doc.size, nextObjectNumber)),
    Root: doc.rootRef ?? ref(1, 0),
    Prev: num(doc.startxref),
  };
  const id = doc.trailer.get('ID');
  if (id) trailer['ID'] = id;
  const info = doc.trailer.get('Info');
  if (info) trailer['Info'] = info;
  if (fontNumber !== null) {
    // Default resources make `/DA`'s `/Helv` resolvable for the text annotations.
    trailer['PLPFont'] = ref(fontNumber, 0);
  }

  const trailerText = `trailer\n${serializeValue(dict(trailer))}\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(trailerText);

  // Text objects and binary image objects were measured in sequence. Rebuild the
  // exact same sequence rather than appending all text after the JPEG bytes.
  const ordered: Uint8Array[] = [original, latin1(prefix)];
  let textIndex = 0;
  for (const object of appended) {
    if (object.bytes) ordered.push(object.bytes);
    else ordered.push(latin1(chunks[textIndex++] ?? ''));
  }
  while (textIndex < chunks.length) ordered.push(latin1(chunks[textIndex++] ?? ''));
  const bytes = concat(ordered);
  return { bytes, annotationsWritten, pagesTouched: touched.length, writtenByPage };
}

/**
 * Existing annotation values, so an update does not drop annotations already there.
 *
 * `/Annots` itself may be a direct array or an indirect array. It must never be
 * appended as one of its own elements. Older builds also produced nested arrays
 * here; flatten those on the next save instead of preserving the corruption.
 */
async function collectAnnotRefs(doc: PdfDocument, page: PageRecord): Promise<PdfValue[]> {
  if (!page.annots) return [];
  const out: PdfValue[] = [];
  const visit = async (value: PdfValue): Promise<void> => {
    if (value.kind === 'array') {
      for (const item of value.value) await visit(item);
      return;
    }
    if (value.kind === 'ref') {
      const target = await doc.getObject(value.num);
      if (target?.kind === 'array') {
        await visit(target);
        return;
      }
      out.push(value);
      return;
    }
    // Direct annotation dictionaries are unusual but legal enough to preserve.
    if (value.kind === 'dict' && value.value.get('Subtype')) out.push(value);
  };
  await visit(page.annots);
  return out;
}

/** The text of a page dictionary, taken verbatim when the object is not compressed. */
async function pageBodyText(doc: PdfDocument, page: PageRecord): Promise<string | null> {
  const raw = doc.rawBodyOf(page.num);
  if (raw !== null) return raw;
  const value = await doc.getObject(page.num);
  if (!value || value.kind !== 'dict') return null;
  return serializeValue(value);
}

async function appendPageContent(
  doc: PdfDocument,
  page: PageRecord,
  body: string,
  contentRef: PdfRef,
): Promise<string> {
  const dict = await doc.dict(await doc.getObject(page.num));
  const contents = dict?.value.get('Contents');
  const refText = `${contentRef.num} ${contentRef.gen} R`;
  if (!contents) return setDictEntry(body, 'Contents', refText);
  if (contents.kind === 'array') {
    const items = contents.value.map((item) => serializeValue(item));
    return setDictEntry(body, 'Contents', `[${[...items, refText].join(' ')}]`);
  }
  return setDictEntry(body, 'Contents', `[${serializeValue(contents)} ${refText}]`);
}

async function addPageImageResources(
  doc: PdfDocument,
  page: PageRecord,
  body: string,
  images: ReadonlyMap<string, number>,
): Promise<string> {
  const resourcesValue = await doc.dict(page.resources ?? undefined);
  const resources = new Map<string, PdfValue>(resourcesValue?.value ?? []);
  const xobjectsValue = await doc.dict(resources.get('XObject') ?? undefined);
  const xobjects = new Map<string, PdfValue>(xobjectsValue?.value ?? []);
  for (const [name, objectNumber] of images) xobjects.set(name, ref(objectNumber, 0));
  resources.set('XObject', { kind: 'dict', value: xobjects });
  return setDictEntry(body, 'Resources', serializeValue({ kind: 'dict', value: resources }));
}

/** A classic cross-reference table, one subsection per contiguous run. */
function buildXrefTable(entries: Map<number, number>, generations: ReadonlyMap<number, number>): string {
  const numbers = [...entries.keys()].sort((a, b) => a - b);
  const lines: string[] = ['xref\n', '0 1\n', '0000000000 65535 f \n'];
  let index = 0;
  while (index < numbers.length) {
    const start = numbers[index]!;
    let end = index;
    while (end + 1 < numbers.length && numbers[end + 1] === numbers[end]! + 1) end++;
    const count = end - index + 1;
    lines.push(`${start} ${count}\n`);
    for (let i = index; i <= end; i++) {
      const number = numbers[i]!;
      const generation = generations.get(number) ?? 0;
      lines.push(`${String(entries.get(number)).padStart(10, '0')} ${String(generation).padStart(5, '0')} n \n`);
    }
    index = end + 1;
  }
  return lines.join('');
}

async function findUnicodeFontRef(
  _doc: PdfDocument,
  root: PdfDict | null,
): Promise<PdfRef | null> {
  const value = root?.value.get('PLPUnicodeFont');
  return value?.kind === 'ref' ? value : null;
}

async function findCidFontNumber(doc: PdfDocument, fontRef: PdfRef): Promise<number> {
  const font = await doc.dict(fontRef);
  const descendants = await doc.array(font?.value.get('DescendantFonts'));
  const first = descendants?.value[0];
  if (first?.kind === 'ref') return first.num;
  throw new Error('已有 Unicode 字体缺少 DescendantFonts 引用');
}

async function findFontDescriptorNumber(doc: PdfDocument, fontRef: PdfRef): Promise<number> {
  const cidNumber = await findCidFontNumber(doc, fontRef);
  const cid = await doc.dict(ref(cidNumber, 0));
  const descriptor = cid?.value.get('FontDescriptor');
  if (descriptor?.kind === 'ref') return descriptor.num;
  throw new Error('已有 Unicode 字体缺少 FontDescriptor');
}

async function findFontFileNumber(doc: PdfDocument, fontRef: PdfRef): Promise<number> {
  const descriptorNumber = await findFontDescriptorNumber(doc, fontRef);
  const descriptor = await doc.dict(ref(descriptorNumber, 0));
  const file = descriptor?.value.get('FontFile2');
  if (file?.kind === 'ref') return file.num;
  throw new Error('已有 Unicode 字体缺少 FontFile2');
}

function fontFile2ObjectBytes(objectNumber: number, bytes: Uint8Array): Uint8Array {
  // The embedded program is stored verbatim. TrueType already has compact tables;
  // avoiding a second compression pass keeps byte offsets simple and portable.
  const uncompressed = `${objectNumber} 0 obj\n<< /Length1 ${bytes.length} /Length ${bytes.length} >>\nstream\n`;
  return concat([latin1(uncompressed), bytes, latin1('\nendstream\nendobj\n')]);
}

function imageObjectBytes(
  objectNumber: number,
  image: { bytes: Uint8Array; width: number; height: number },
): Uint8Array {
  const header = `${objectNumber} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${image.width} ` +
    `/Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
    `/Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`;
  return concat([latin1(header), image.bytes, latin1('\nendstream\nendobj\n')]);
}

function byteLength(text: string): number {
  let length = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) length += 1;
    else if (code <= 0x7ff) length += 2;
    else if (code >= 0xd800 && code <= 0xdbff) { length += 4; i++; }
    else length += 3;
  }
  return length;
}

function latin1(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
