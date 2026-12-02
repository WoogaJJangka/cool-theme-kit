/**
 * The glyph outlines of a WOFF 1 or TrueType font, by code point: enough to tell whether two characters draw the same
 * glyph (equal `glyf` bytes). Only for the tests: the extension does not read fonts.
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const tables = (font: Buffer): Map<string, Buffer> => {
  const result = new Map<string, Buffer>();
  const signature = font.toString('latin1', 0, 4);
  if (signature === 'wOFF') {
    const count = font.readUInt16BE(12);
    for (let index = 0; index < count; index++) {
      const entry = 44 + index * 20;
      const offset = font.readUInt32BE(entry + 4);
      const compressed = font.readUInt32BE(entry + 8);
      const length = font.readUInt32BE(entry + 12);
      const data = font.subarray(offset, offset + compressed);
      result.set(font.toString('latin1', entry, entry + 4), compressed < length ? inflateSync(data) : data);
    }
    return result;
  }
  const count = font.readUInt16BE(4);
  for (let index = 0; index < count; index++) {
    const entry = 12 + index * 16;
    const offset = font.readUInt32BE(entry + 8);
    result.set(font.toString('latin1', entry, entry + 4), font.subarray(offset, offset + font.readUInt32BE(entry + 12)));
  }
  return result;
};

/** code point -> glyph index, from the Unicode subtables of `cmap` (formats 4 and 12) */
const characterMap = (cmap: Buffer): Map<number, number> => {
  const result = new Map<number, number>();
  const count = cmap.readUInt16BE(2);
  for (let index = 0; index < count; index++) {
    const offset = cmap.readUInt32BE(4 + index * 8 + 4);
    const format = cmap.readUInt16BE(offset);
    if (format === 4) {
      const segments = cmap.readUInt16BE(offset + 6) / 2;
      const ends = offset + 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const ranges = deltas + segments * 2;
      for (let segment = 0; segment < segments; segment++) {
        const end = cmap.readUInt16BE(ends + segment * 2);
        const start = cmap.readUInt16BE(starts + segment * 2);
        const delta = cmap.readInt16BE(deltas + segment * 2);
        const range = cmap.readUInt16BE(ranges + segment * 2);
        for (let code = start; code <= end && code !== 0xFF_FF; code++) {
          let glyph: number;
          if (range === 0) glyph = (code + delta) & 0xFF_FF;
          else {
            const at = ranges + segment * 2 + range + (code - start) * 2;
            glyph = cmap.readUInt16BE(at);
            if (glyph !== 0) glyph = (glyph + delta) & 0xFF_FF;
          }
          if (glyph !== 0 && !result.has(code)) result.set(code, glyph);
        }
      }
    } else if (format === 12) {
      const groups = cmap.readUInt32BE(offset + 12);
      for (let group = 0; group < groups; group++) {
        const at = offset + 16 + group * 12;
        const start = cmap.readUInt32BE(at);
        const end = cmap.readUInt32BE(at + 4);
        const first = cmap.readUInt32BE(at + 8);
        for (let code = start; code <= end; code++) if (!result.has(code)) result.set(code, first + code - start);
      }
    }
  }
  return result;
};

/**
 * @returns the outline of the glyph of a code point (the bytes of its `glyf` entry), or undefined when the font has none
 */
export const readGlyphs = (path: string): ((code: number) => string | undefined) => {
  const font = tables(readFileSync(path));
  const head = font.get('head');
  const loca = font.get('loca');
  const glyf = font.get('glyf');
  const cmap = font.get('cmap');
  if (!head || !loca || !glyf || !cmap) throw new Error(`${path}: not a TrueType font`);
  const long = head.readInt16BE(50) === 1;
  const location = (glyph: number) => (long ? loca.readUInt32BE(glyph * 4) : loca.readUInt16BE(glyph * 2) * 2);
  const characters = characterMap(cmap);
  return (code) => {
    const glyph = characters.get(code);
    return glyph === undefined ? undefined : glyf.subarray(location(glyph), location(glyph + 1)).toString('hex');
  };
};

/** The code point of a `fontCharacter` of a product icon theme (`\\ea01`) */
export const codePoint = (fontCharacter: string): number =>
  fontCharacter.startsWith('\\') ? Number.parseInt(fontCharacter.slice(1), 16) : fontCharacter.codePointAt(0) ?? 0;
