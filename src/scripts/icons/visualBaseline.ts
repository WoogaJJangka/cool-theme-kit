/**
 * The baseline of the visual check of the icons (`bun run check:visual`, checkVisual.ts): for each icon style, the look
 * of every icon the generator writes, as a line of a json file in git (`test/visual/baseline`). An icon that looks
 * different is a line of the diff of a pull request; the images themselves are not kept in git.
 *
 * A look is the hash of the pixels and a sketch of them. The hash alone is not enough: the renderer does not round the
 * same on every computer (Linux and Windows drew one pixel of one icon one step apart, in 34 of 10,448 icons), and a
 * hash cannot tell that from another drawing. The sketch can: see `sketchOf`.
 */
import { IconStyle } from 'src/@types/config';
import { compareCodeUnits } from 'src/helpers/utils';

import type { AtomConfig } from 'src/@types/config';

/** The sums of a sketch */
const SUMS = 8;

/** 32 bits that depend on a position only (the finalizer of MurmurHash3): the same on every computer */
const bitsOf = (position: number): number => {
  let bits = Math.imul(position + 1, 0x9E_37_79_B1);
  bits = Math.imul(bits ^ (bits >>> 16), 0x85_EB_CA_6B);
  bits = Math.imul(bits ^ (bits >>> 13), 0xC2_B2_AE_35);
  return bits ^ (bits >>> 16);
};

/** The sums of the sketch in a look, if it has them */
const sketchIn = (look: string): number[] | undefined => {
  const sums = look
    .split(' ')
    .slice(1)
    .map((sum) => Number.parseInt(sum, 36));
  return sums.length === SUMS && sums.every((sum) => Number.isSafeInteger(sum)) ? sums : undefined;
};

export const VISUAL_GROUPS = ['files', 'folders', 'foldersOpen'] as const;

export type VisualGroup = (typeof VISUAL_GROUPS)[number];

/** The look of each icon (`lookOf`: the hash of its pixels, then their sketch), by icon name, in each folder of the theme */
export type Baseline = Record<VisualGroup, Record<string, string>>;

/** `rounded`: the icons whose pixels are not the ones of the baseline, but only by the rounding of another computer */
export type GroupChanges = { added: string[]; changed: string[]; removed: string[]; rounded: string[] };

export type BaselineChanges = Record<VisualGroup, GroupChanges>;

/** The settings the icons are generated with: the default ones (what the package ships), then each other style */
export const VISUAL_VARIANTS: ReadonlyArray<{ id: string; settings: Partial<AtomConfig> }> = [
  { id: 'glass', settings: {} },
  { id: 'glossy', settings: { iconStyle: IconStyle.Glossy } },
  { id: 'tile', settings: { iconStyle: IconStyle.Tile } },
  { id: 'flat', settings: { iconStyle: IconStyle.Flat } },
];

/**
 * `go~-123.svg` -> `go`: the name of an icon without the hash of the settings it was written for, which changes with
 * any filter setting while the icon stays the same one
 */
export const iconNameOf = (file: string): string => {
  const name = file.endsWith('.svg') ? file.slice(0, -'.svg'.length) : file;
  const hash = name.lastIndexOf('~');
  return hash > 0 && /^-?\d+$/.test(name.slice(hash + 1)) ? name.slice(0, hash) : name;
};

export const emptyBaseline = (): Baseline => ({ files: {}, folders: {}, foldersOpen: {} });

export const SKETCH_SIZE = SUMS;

/**
 * How far a sum of the sketch may be from the one of the baseline: the same icon drawn on another computer. Seen
 * between Windows and Linux: one pixel of an icon, one step of 255 (the renderer rounds a half differently). A sum
 * moves by at most the steps that changed, so this lets 16 steps through, spread over the icon or on one pixel: nothing
 * an eye sees. A change of the drawing moves hundreds of steps.
 */
export const SKETCH_TOLERANCE = 16;

/**
 * A sketch of the pixels of an icon (`rgba`, not premultiplied): eight sums of every value of the image as it is seen
 * (colors multiplied by their alpha: the color of a nearly transparent pixel is noise), each value added or subtracted
 * as the bits of its position say. Two images that differ by a few steps have sums a few steps apart, where their
 * hashes say nothing; images that differ by more have sums far apart, in one of the eight at least.
 */
export const sketchOf = (rgba: Uint8Array): number[] => {
  const sums = Array.from({ length: SKETCH_SIZE }, () => 0);
  for (let pixel = 0; pixel + 3 < rgba.length; pixel += 4) {
    const alpha = rgba[pixel + 3];
    for (let channel = 0; channel < 4; channel++) {
      const value = channel === 3 ? alpha : Math.round((rgba[pixel + channel] * alpha) / 255);
      if (value === 0) continue;
      const bits = bitsOf(pixel + channel);
      for (let sum = 0; sum < SKETCH_SIZE; sum++) sums[sum] += (bits >>> sum) & 1 ? value : -value;
    }
  }
  return sums;
};

/** What the baseline keeps of an icon: `<hash> <sum> … <sum>` (the sums in base 36), or the hash alone */
export const lookOf = (hash: string, sketch: number[]): string => [hash, ...sketch.map((sum) => sum.toString(36))].join(' ');

/** The hash of a look: the name of its image among the ones kept of the earlier runs */
export const hashOf = (look: string): string => look.split(' ')[0];

/** Whether two looks are of the same image: the same pixels, or pixels a rounding apart */
export const sameLook = (expected: string, actual: string): boolean => {
  if (hashOf(expected) === hashOf(actual)) return true;
  const before = sketchIn(expected);
  const after = sketchIn(actual);
  return before !== undefined && after !== undefined && before.every((sum, index) => Math.abs(sum - after[index]) <= SKETCH_TOLERANCE);
};

/** The icons that are new, look different or are gone, by their names in the order of the baseline files */
export const compareBaselines = (expected: Baseline, actual: Baseline): BaselineChanges => {
  const changes = {} as BaselineChanges;
  for (const group of VISUAL_GROUPS) {
    const before = expected[group];
    const after = actual[group];
    const names = Object.keys(after).sort(compareCodeUnits);
    const known = names.filter((name) => before[name] !== undefined);
    changes[group] = {
      added: names.filter((name) => before[name] === undefined),
      changed: known.filter((name) => !sameLook(before[name], after[name])),
      removed: Object.keys(before).filter((name) => after[name] === undefined).sort(compareCodeUnits),
      rounded: known.filter((name) => hashOf(before[name]) !== hashOf(after[name]) && sameLook(before[name], after[name])),
    };
  }
  return changes;
};

/**
 * The baseline to write: what is drawn now, but an icon that only another rounding tells from the baseline keeps its
 * line (updating on Windows, then on Linux, must not rewrite the lines of the same icons each time)
 */
export const updatedBaseline = (expected: Baseline, actual: Baseline): Baseline => {
  const baseline = emptyBaseline();
  for (const group of VISUAL_GROUPS) {
    for (const [name, look] of Object.entries(actual[group])) {
      const before = expected[group][name];
      // a line without a sketch (written by hand) is written again
      baseline[group][name] = before !== undefined && sketchIn(before) !== undefined && sameLook(before, look) ? before : look;
    }
  }
  return baseline;
};

/** The icons that fail the check: not the ones that are only rounded differently */
export const countChanges = (changes: BaselineChanges): number =>
  VISUAL_GROUPS.reduce((total, group) => total + changes[group].added.length + changes[group].changed.length + changes[group].removed.length, 0);

/** One icon a line, sorted by name: a change of an icon is one line of a diff, wherever it was written */
export const serializeBaseline = (baseline: Baseline): string => {
  const groups = VISUAL_GROUPS.map((group) => {
    const lines = Object.keys(baseline[group])
      .sort(compareCodeUnits)
      .map((name) => `    ${JSON.stringify(name)}: ${JSON.stringify(baseline[group][name])}`);
    return lines.length > 0 ? `  ${JSON.stringify(group)}: {\n${lines.join(',\n')}\n  }` : `  ${JSON.stringify(group)}: {}`;
  });
  return `{\n${groups.join(',\n')}\n}\n`;
};

/** A baseline file read: only its hashes, a missing folder has none */
export const parseBaseline = (text: string): Baseline => {
  const parsed = JSON.parse(text) as Partial<Record<VisualGroup, Record<string, unknown>>> | null;
  const baseline = emptyBaseline();
  for (const group of VISUAL_GROUPS) {
    for (const [name, hash] of Object.entries(parsed?.[group] ?? {})) {
      if (typeof hash === 'string') baseline[group][name] = hash;
    }
  }
  return baseline;
};
