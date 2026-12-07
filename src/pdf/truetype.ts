/** Minimal TrueType metrics/Unicode cmap reader for embedded annotation fonts. */

interface CmapGroup {
  start: number;
  end: number;
  glyph: number;
}

export class TrueTypeFont {
  private readonly view: DataView;
  private readonly tables = new Map<string, { offset: number; length: number }>();
  private readonly groups: CmapGroup[];
  readonly unitsPerEm: number;
  readonly bbox: { xMin: number; yMin: number; xMax: number; yMax: number };
  private readonly metricCount: number;
  private readonly lastAdvance: number;

  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tableCount = this.u16(4);
    for (let i = 0; i < tableCount; i++) {
      const offset = 12 + i * 16;
      this.tables.set(this.ascii(offset, 4), { offset: this.u32(offset + 8), length: this.u32(offset + 12) });
    }
    const head = this.table('head');
    const hhea = this.table('hhea');
    const hmtx = this.table('hmtx');
    this.unitsPerEm = this.u16(head.offset + 18);
    if (this.unitsPerEm <= 0) throw new Error('字体 unitsPerEm 无效');
    this.bbox = {
      xMin: this.i16(head.offset + 36), yMin: this.i16(head.offset + 38),
      xMax: this.i16(head.offset + 40), yMax: this.i16(head.offset + 42),
    };
    this.metricCount = this.u16(hhea.offset + 34);
    if (this.metricCount <= 0) throw new Error('字体没有水平度量');
    this.lastAdvance = this.u16(hmtx.offset + (this.metricCount - 1) * 4);
    this.groups = this.readUnicodeCmap();
  }

  glyphId(codePoint: number): number {
    let low = 0;
    let high = this.groups.length - 1;
    while (low <= high) {
      const mid = (low + high) >>> 1;
      const group = this.groups[mid]!;
      if (codePoint < group.start) high = mid - 1;
      else if (codePoint > group.end) low = mid + 1;
      else return group.glyph + codePoint - group.start;
    }
    return 0;
  }

  /** Advance width in PDF text units (1/1000 em). */
  width(glyphId: number): number {
    const hmtx = this.table('hmtx').offset;
    const index = Math.min(Math.max(0, glyphId), this.metricCount - 1);
    const advance = index < this.metricCount ? this.u16(hmtx + index * 4) : this.lastAdvance;
    return Math.round((advance * 1000) / this.unitsPerEm);
  }

  scaledBBox(): [number, number, number, number] {
    const scale = 1000 / this.unitsPerEm;
    return [
      Math.round(this.bbox.xMin * scale), Math.round(this.bbox.yMin * scale),
      Math.round(this.bbox.xMax * scale), Math.round(this.bbox.yMax * scale),
    ];
  }

  private readUnicodeCmap(): CmapGroup[] {
    const cmap = this.table('cmap').offset;
    const count = this.u16(cmap + 2);
    let format4 = 0;
    for (let i = 0; i < count; i++) {
      const record = cmap + 4 + i * 8;
      const platform = this.u16(record);
      const encoding = this.u16(record + 2);
      const offset = cmap + this.u32(record + 4);
      const format = this.u16(offset);
      if (format === 12 && platform === 3 && encoding === 10) return this.readFormat12(offset);
      if (format === 4 && platform === 3 && encoding === 1) format4 = offset;
    }
    if (format4) return this.readFormat4(format4);
    throw new Error('字体缺少受支持的 Unicode cmap（需要 format 4 或 12）');
  }

  private readFormat12(offset: number): CmapGroup[] {
    const count = this.u32(offset + 12);
    const groups: CmapGroup[] = [];
    for (let i = 0; i < count; i++) {
      const p = offset + 16 + i * 12;
      groups.push({ start: this.u32(p), end: this.u32(p + 4), glyph: this.u32(p + 8) });
    }
    return groups;
  }

  private readFormat4(offset: number): CmapGroup[] {
    const segmentCount = this.u16(offset + 6) / 2;
    const endBase = offset + 14;
    const startBase = endBase + segmentCount * 2 + 2;
    const deltaBase = startBase + segmentCount * 2;
    const rangeBase = deltaBase + segmentCount * 2;
    const groups: CmapGroup[] = [];
    for (let i = 0; i < segmentCount; i++) {
      const end = this.u16(endBase + i * 2);
      const start = this.u16(startBase + i * 2);
      const delta = this.i16(deltaBase + i * 2);
      const rangeOffsetPosition = rangeBase + i * 2;
      const rangeOffset = this.u16(rangeOffsetPosition);
      if (start === 0xffff) continue;
      if (rangeOffset === 0) {
        groups.push({ start, end, glyph: (start + delta) & 0xffff });
      } else {
        // Common fallback fonts use idRangeOffset; retain each mapped codepoint as a singleton.
        for (let cp = start; cp <= end; cp++) {
          const glyph = this.format4GlyphAt(rangeOffsetPosition, rangeOffset, cp, start, delta);
          if (glyph !== 0) groups.push({ start: cp, end: cp, glyph });
        }
      }
    }
    return groups.sort((a, b) => a.start - b.start);
  }

  private format4GlyphAt(rangePosition: number, rangeOffset: number, codePoint: number, start: number, delta: number): number {
    const glyphOffset = rangePosition + rangeOffset + (codePoint - start) * 2;
    const glyph = this.u16(glyphOffset);
    return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
  }

  private table(tag: string): { offset: number; length: number } {
    const table = this.tables.get(tag);
    if (!table) throw new Error(`字体缺少 ${tag} 表`);
    return table;
  }

  private u16(offset: number): number { return this.view.getUint16(offset, false); }
  private i16(offset: number): number { return this.view.getInt16(offset, false); }
  private u32(offset: number): number { return this.view.getUint32(offset, false); }
  private ascii(offset: number, length: number): string {
    return String.fromCharCode(...this.bytes.subarray(offset, offset + length));
  }
}

let fontPromise: Promise<TrueTypeFont> | null = null;

export async function loadAnnotationFont(): Promise<TrueTypeFont> {
  if (!fontPromise) {
    fontPromise = (async () => {
      const response = await fetch(`${import.meta.env.BASE_URL}standard_fonts/DroidSansFallback.ttf`);
      if (!response.ok) throw new Error(`无法加载页面文字字体：HTTP ${response.status}`);
      return new TrueTypeFont(new Uint8Array(await response.arrayBuffer()));
    })();
  }
  return fontPromise;
}
