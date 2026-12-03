/**
 * The baseline of the visual check of the icons (`bun run check:visual`, checkVisual.ts): for each icon style, the hash
 * of the pixels of every icon the generator writes. A hash is a line of a json file in git (`test/visual/baseline`), so
 * an icon that looks different is a line of the diff of a pull request; the images themselves are not kept in git.
 */
import { IconStyle } from 'src/@types/config';
import { compareCodeUnits } from 'src/helpers/utils';

import type { AtomConfig } from 'src/@types/config';

export const VISUAL_GROUPS = ['files', 'folders', 'foldersOpen'] as const;

export type VisualGroup = (typeof VISUAL_GROUPS)[number];

/** The hash of the pixels of each icon, by icon name, in each folder of the theme */
export type Baseline = Record<VisualGroup, Record<string, string>>;

export type GroupChanges = { added: string[]; changed: string[]; removed: string[] };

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

/** The icons that are new, look different or are gone, by their names in the order of the baseline files */
export const compareBaselines = (expected: Baseline, actual: Baseline): BaselineChanges => {
  const changes = {} as BaselineChanges;
  for (const group of VISUAL_GROUPS) {
    const before = expected[group];
    const after = actual[group];
    const names = Object.keys(after).sort(compareCodeUnits);
    changes[group] = {
      added: names.filter((name) => before[name] === undefined),
      changed: names.filter((name) => before[name] !== undefined && before[name] !== after[name]),
      removed: Object.keys(before).filter((name) => after[name] === undefined).sort(compareCodeUnits),
    };
  }
  return changes;
};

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
