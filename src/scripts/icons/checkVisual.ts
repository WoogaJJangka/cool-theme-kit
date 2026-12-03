/**
 * Visual check of the icons: generates the icons as the extension does, in each icon style, draws every one of them and
 * compares its look (the hash of its pixels and a sketch of them, visualBaseline.ts) with the baseline in git
 * (`test/visual/baseline/<style>.json`). An icon that looks different, a new one or one that is gone fails the check,
 * until the baseline is written again on purpose. An icon whose pixels are a rounding of the renderer away from the
 * baseline (another computer drew it) is the same icon. An icon the renderer cannot read at all always fails the check:
 * such a file is no image for VS Code either.
 *
 * Usage: bun run check:visual [-- --update] [--only <styles, with commas>] [--cache]
 *   --update   write the baseline from what is drawn now (after looking at the sheets)
 *   --only     glass, glossy, tile, flat: check these styles only
 *   --cache    keep the images for the "before" of a later run in CI too (they are always kept outside of it)
 *
 * What changed is drawn on a sheet for each style, `out/visual/diff/<style>.png` (not in git): before and after, on the
 * dark and the light background. "Before" comes from the images of the earlier runs on this computer
 * (`out/visual/cache`, by hash): an icon never drawn here with its baseline look has an empty box.
 *
 * The renderer is resvg, not the browser of VS Code, without any font (an icon drawn with `<text>` has no text here):
 * this checks that the icons stay as they were, not how VS Code shows them.
 */
import { Resvg } from '@resvg/resvg-js';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareCodeUnits } from 'src/helpers/utils';
import { IconThemeGenerator } from 'src/icons/generators/IconThemeGenerator';

import {
  compareBaselines,
  countChanges,
  emptyBaseline,
  hashOf,
  iconNameOf,
  lookOf,
  parseBaseline,
  serializeBaseline,
  sketchOf,
  updatedBaseline,
  VISUAL_GROUPS,
  VISUAL_VARIANTS,
} from './visualBaseline';

import type { Baseline, BaselineChanges, VisualGroup } from './visualBaseline';

const root = join(__dirname, '..', '..', '..');
const BASELINES = join(root, 'test', 'visual', 'baseline');
/** A folder of the repository that git ignores, never a path of the command line */
const OUTPUT = join(root, 'out', 'visual');
const WORK = join(OUTPUT, 'work');
const CACHE = join(OUTPUT, 'cache');
const DIFF = join(OUTPUT, 'diff');

/** The icons are drawn at twice the size of the explorer: a pixel of a high resolution screen */
const SIZE = 32;
/** The icons listed for each kind of change, and drawn on a sheet, at most */
const LISTED = 30;
const DRAWN = 200;

/** One font file for the labels of the sheets where there is one: loading every system font takes seconds */
const LABEL_FONT = 'C:/Windows/Fonts/segoeui.ttf';
const SHEET_FONT = existsSync(LABEL_FONT) ? { defaultFontFamily: 'Segoe UI', fontFiles: [LABEL_FONT], loadSystemFonts: false } : { loadSystemFonts: true };

type Drawn = { error?: string; hash: string; look: string; png: Buffer };

/**
 * The pixels of an icon as VS Code sizes it (its width), without fonts (they differ on every computer). The pixels
 * themselves are the same everywhere but for the rounding of the renderer: the look has a sketch for that
 */
const draw = (svg: string): Drawn => {
  try {
    const image = new Resvg(svg, { fitTo: { mode: 'width', value: SIZE }, font: { loadSystemFonts: false } }).render();
    const hash = createHash('sha256').update(`${image.width}x${image.height}:`).update(image.pixels).digest('hex').slice(0, 12);
    return { hash, look: lookOf(hash, sketchOf(image.pixels)), png: image.asPng() };
  } catch (error) {
    return { error: String(error), hash: 'error', look: 'error', png: Buffer.alloc(0) };
  }
};

/** The baseline of a style in git; none yet for a new style */
const readBaseline = (file: string): Baseline => {
  try {
    return parseBaseline(readFileSync(file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyBaseline();
    throw error;
  }
};

/** The icons of one style, generated like the ones of the package, drawn */
const drawVariant = async (variant: (typeof VISUAL_VARIANTS)[number]) => {
  const output = join(WORK, variant.id);
  rmSync(output, { force: true, recursive: true });
  mkdirSync(output, { recursive: true });
  await new IconThemeGenerator(variant.settings, { dist: output, iconGenerator: join(root, 'iconGenerator') }).createJsonTheme();

  const hashes = emptyBaseline();
  const images = new Map<string, Buffer>();
  const errors: string[] = [];
  for (const group of VISUAL_GROUPS) {
    const folder = join(output, group);
    for (const file of readdirSync(folder).filter((item) => item.endsWith('.svg')).sort(compareCodeUnits)) {
      const { error, hash, look, png } = draw(readFileSync(join(folder, file), 'utf8'));
      hashes[group][iconNameOf(file)] = look;
      images.set(hash, png);
      if (error) errors.push(`${group}/${iconNameOf(file)}: ${error}`);
    }
  }
  rmSync(output, { force: true, recursive: true });
  return { errors, hashes, images };
};

/**
 * The images drawn, kept by hash for the "before" of a later run. Not in CI, where no later run sees them, unless it is
 * asked for (`--cache`: the weekly sync draws the icons before and after it updates them)
 */
const remember = (images: Map<string, Buffer>) => {
  if (process.env.CI && !process.argv.includes('--cache')) return;
  mkdirSync(CACHE, { recursive: true });
  const known = new Set(readdirSync(CACHE));
  for (const [hash, png] of images) {
    if (png.length > 0 && !known.has(`${hash}.png`)) writeFileSync(join(CACHE, `${hash}.png`), png);
  }
};

const escapeXml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const ROW = 76;
const PANEL = 228;
const BACKGROUNDS = ['#191a1c', '#f7f8fa'];

/** Before and after at the drawn size and enlarged, on one background; an empty box where there is no image */
const panel = (left: number, top: number, before: Buffer | undefined, after: Buffer | undefined) => {
  const cell = (png: Buffer | undefined, x: number, y: number, side: number) =>
    png && png.length > 0
      ? `<image x="${x}" y="${y}" width="${side}" height="${side}" image-rendering="optimizeSpeed" href="data:image/png;base64,${png.toString('base64')}"/>`
      : `<rect x="${x + 0.5}" y="${y + 0.5}" width="${side - 1}" height="${side - 1}" fill="none" stroke="#888" stroke-dasharray="2 2"/>`;
  return cell(before, left + 6, top + 22, SIZE) + cell(after, left + 44, top + 22, SIZE) + cell(before, left + 86, top + 6, SIZE * 2) + cell(after, left + 156, top + 6, SIZE * 2);
};

/** The sheet of the icons of a style that changed or are new: `before | after`, small and enlarged, dark then light */
const drawSheet = (id: string, changes: BaselineChanges, expected: Baseline, actual: Baseline, images: Map<string, Buffer>) => {
  const rows = VISUAL_GROUPS.flatMap((group) => [...changes[group].changed, ...changes[group].added].map((name) => ({ group, name }))).slice(0, DRAWN);
  // only icons that are gone: nothing to draw
  if (rows.length === 0) return '';

  const cached = (hash: string | undefined) => (hash && existsSync(join(CACHE, `${hash}.png`)) ? readFileSync(join(CACHE, `${hash}.png`)) : undefined);
  const width = PANEL * BACKGROUNDS.length + 260;
  const height = rows.length * ROW;
  let body = `<rect width="${width}" height="${height}" fill="#2b2d30"/>`;
  for (const [index, { group, name }] of rows.entries()) {
    const top = index * ROW;
    const was = expected[group][name] === undefined ? undefined : hashOf(expected[group][name]);
    const before = cached(was);
    const after = images.get(hashOf(actual[group][name]));
    for (const [side, background] of BACKGROUNDS.entries()) {
      body += `<rect x="${side * PANEL}" y="${top + 1}" width="${PANEL - 2}" height="${ROW - 2}" fill="${background}"/>` + panel(side * PANEL, top, before, after);
    }
    const note = was === undefined ? 'new' : `${was} → ${hashOf(actual[group][name])}`;
    body += `<text x="${PANEL * BACKGROUNDS.length + 8}" y="${top + 32}" font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="#dfe1e5">${escapeXml(`${group}/${name}`.slice(0, 40))}</text>`;
    body += `<text x="${PANEL * BACKGROUNDS.length + 8}" y="${top + 50}" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#9da0a8">${escapeXml(note)}</text>`;
  }

  mkdirSync(DIFF, { recursive: true });
  const file = join(DIFF, `${id}.png`);
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
  writeFileSync(file, new Resvg(sheet, { font: SHEET_FONT }).render().asPng());
  return file;
};

const list = (title: string, group: VisualGroup, names: string[]) => {
  if (names.length === 0) return;
  const more = names.length > LISTED ? ` … and ${names.length - LISTED} more` : '';
  console.log(`    ${title} in ${group} (${names.length}): ${names.slice(0, LISTED).join(', ')}${more}`);
};

const check = async () => {
  const update = process.argv.includes('--update');
  const onlyIndex = process.argv.indexOf('--only');
  // the styles asked for, taken from the list of this script: nothing of the command line becomes a path
  const asked = new Set(onlyIndex === -1 ? [] : (process.argv[onlyIndex + 1] ?? '').split(','));
  const variants = VISUAL_VARIANTS.filter((variant) => asked.size === 0 || asked.has(variant.id));
  if (variants.length === 0) throw new Error(`No such style. Known: ${VISUAL_VARIANTS.map((variant) => variant.id).join(', ')}`);

  rmSync(DIFF, { force: true, recursive: true });
  let different = 0;
  let unreadable = 0;
  for (const variant of variants) {
    const file = join(BASELINES, `${variant.id}.json`);
    const expected = readBaseline(file);
    const { errors, hashes, images } = await drawVariant(variant);
    const changes = compareBaselines(expected, hashes);
    const count = countChanges(changes);
    const total = VISUAL_GROUPS.reduce((sum, group) => sum + Object.keys(hashes[group]).length, 0);
    const rounded = VISUAL_GROUPS.reduce((sum, group) => sum + changes[group].rounded.length, 0);

    console.log(
      `${variant.id}: ${total} icons, ${count === 0 ? 'all as in the baseline' : `${count} not as in the baseline`}` +
        (rounded > 0 ? `; ${rounded} are rounded differently by this computer (the same icons, not counted)` : ''),
    );
    for (const group of VISUAL_GROUPS) {
      list('look different', group, changes[group].changed);
      list('new', group, changes[group].added);
      list('gone', group, changes[group].removed);
    }
    for (const error of errors) console.error(`    cannot be drawn: ${error}`);
    unreadable += errors.length;
    if (count > 0) {
      const sheet = drawSheet(variant.id, changes, expected, hashes, images);
      if (sheet) console.log(`    before and after: ${sheet}`);
    }
    // also when nothing looks different: the lines of a baseline without sketches are written again
    const written = serializeBaseline(updatedBaseline(expected, hashes));
    if (update && errors.length === 0 && written !== serializeBaseline(expected)) {
      mkdirSync(BASELINES, { recursive: true });
      writeFileSync(file, written);
      console.log(`    baseline written: ${file}`);
    }
    remember(images);
    different += count;
  }
  rmSync(WORK, { force: true, recursive: true });

  if (unreadable > 0) {
    console.error(`\n${unreadable} icons cannot be drawn: the svg file is not one a renderer reads. No baseline is written for their style.`);
    process.exitCode = 1;
  } else if (different > 0 && !update) {
    console.error(
      `\n${different} icons are not as in the baseline. Look at the sheets in out/visual/diff, then either fix the change or,` +
        ' when it is meant, write the baseline again: bun run check:visual -- --update',
    );
    process.exitCode = 1;
  }
};

// ts-node runs it as CommonJS, without top-level await
// eslint-disable-next-line unicorn/prefer-top-level-await
check().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
