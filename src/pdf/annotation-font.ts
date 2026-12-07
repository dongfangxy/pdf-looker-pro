/** Unicode FreeText appearance and CMap generation for the embedded annotation font. */
import type { TrueTypeFont } from './truetype.js';

export interface GlyphRun {
  /** Two-byte CIDs (the font uses CIDToGIDMap Identity). */
  hex: string;
  width: number;
}

export function encodeText(font: TrueTypeFont, text: string): { runs: GlyphRun[]; glyphs: Map<number, number> } {
  const glyphs = new Map<number, number>();
  let totalWidth = 0;
  let hex = '';
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    const glyph = font.glyphId(cp);
    if (glyph === 0 && cp !== 0x20 && cp !== 0x0a && cp !== 0x0d) {
      throw new Error(`页面文字字体缺少字符 U+${cp.toString(16).toUpperCase()}：${char}`);
    }
    glyphs.set(glyph, cp);
    hex += glyph.toString(16).padStart(4, '0').toUpperCase();
    totalWidth += font.width(glyph);
  }
  return { runs: [{ hex, width: totalWidth }], glyphs };
}

export function buildToUnicode(glyphs: ReadonlyMap<number, number>): string {
  const entries = [...glyphs.entries()].filter(([gid]) => gid !== 0).sort((a, b) => a[0] - b[0]);
  const blocks: string[] = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
  ];
  for (let start = 0; start < entries.length; start += 100) {
    const block = entries.slice(start, start + 100);
    blocks.push(`${block.length} beginbfchar`);
    for (const [gid, cp] of block) {
      let unicode = cp.toString(16).toUpperCase().padStart(4, '0');
      if (cp > 0xffff) {
        const value = cp - 0x10000;
        const high = 0xd800 + (value >>> 10);
        const low = 0xdc00 + (value & 0x3ff);
        unicode = high.toString(16).toUpperCase().padStart(4, '0') + low.toString(16).toUpperCase().padStart(4, '0');
      }
      blocks.push(`<${gid.toString(16).toUpperCase().padStart(4, '0')}> <${unicode}>`);
    }
    blocks.push('endbfchar');
  }
  blocks.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
  return blocks.join('\n');
}

export function buildWidths(font: TrueTypeFont, glyphs: Iterable<number>): Array<{ gid: number; width: number }> {
  const used = [...new Set([...glyphs].filter(gid => gid !== 0))].sort((a, b) => a - b);
  // Syntax is built by the caller's PDF value helpers; this plain structure keeps
  // font math independent from object serialisation.
  return used.map(gid => ({ gid, width: font.width(gid) }));
}

export interface FreeTextLayout {
  lines: Array<{ hex: string; width: number }>;
  fontSize: number;
  lineHeight: number;
}

/** Greedy character wrapping; spaces and CJK characters can both break a line. */
export function layoutFreeText(font: TrueTypeFont, text: string, maxWidth: number, requestedSize: number): FreeTextLayout {
  const fontSize = Math.max(6, requestedSize);
  const scale = fontSize / 1000;
  const lines: Array<{ hex: string; width: number }> = [];
  for (const sourceLine of text.split(/\r?\n/)) {
    let current = '';
    let currentWidth = 0;
    const push = (): void => {
      const encoded = encodeText(font, current);
      lines.push({ hex: encoded.runs[0]?.hex ?? '', width: currentWidth * scale });
    };
    for (const char of sourceLine) {
      const cp = char.codePointAt(0) ?? 0;
      const glyph = font.glyphId(cp);
      const charWidth = font.width(glyph) * scale;
      if (current.length > 0 && currentWidth + charWidth > maxWidth) {
        push();
        current = '';
        currentWidth = 0;
      }
      current += char;
      currentWidth += charWidth;
    }
    push();
  }
  return { lines, fontSize, lineHeight: fontSize * 1.25 };
}

export function freeTextAppearance(
  font: TrueTypeFont,
  text: string,
  width: number,
  height: number,
  requestedSize: number,
): { operators: string; glyphs: Map<number, number> } {
  const innerWidth = Math.max(1, width - 8);
  const layout = layoutFreeText(font, text, innerWidth, requestedSize);
  const glyphs = new Map<number, number>();
  for (const line of text.split(/\r?\n/)) {
    for (const [gid, cp] of encodeText(font, line).glyphs) glyphs.set(gid, cp);
  }
  const parts = [
    'q',
    '1 1 1 rg',
    `0 0 ${Math.max(1, width)} ${Math.max(1, height)} re f`,
    'Q',
    'q',
    '0 0 0 rg',
    'BT',
    `/PLPUF ${layout.fontSize} Tf`,
  ];
  let baseline = Math.max(layout.fontSize, height - 4 - layout.fontSize);
  for (const line of layout.lines) {
    parts.push(`1 0 0 1 4 ${baseline.toFixed(2)} Tm`);
    if (line.hex) parts.push(`<${line.hex}> Tj`);
    baseline -= layout.lineHeight;
  }
  parts.push('ET', 'Q');
  return { operators: parts.join('\n'), glyphs };
}
