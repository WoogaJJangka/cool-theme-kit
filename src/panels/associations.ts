import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findCustomIcon, getCustomIconName, isCustomIconPath, resolveCustomIconPath } from 'src/helpers/customIcons';
import { getFilesPath, getFoldersPath } from 'src/helpers/constants';
import { normalizeName } from 'src/helpers/utils';
import { getFileConfigHash } from 'src/icons/configUtils';
import { hashedIconName, IconThemeGenerator } from 'src/icons/generators/IconThemeGenerator';

import type { AtomConfig } from 'src/@types/config';
import type { IconAssociations } from 'src/@types/associations';
import type { FileCopy } from 'src/helpers/fileCopies';
import type { GeneratorPaths } from 'src/icons/generators/IconThemeGenerator';

/** The three settings of the icons given to names: file names and extensions, folder names, language ids */
const SETTINGS = {
  files: 'filesAssociations',
  folders: 'foldersAssociations',
  languages: 'languagesAssociations',
} as const;

/** The longest name or icon value taken: a setting is no place for more */
const MAX_LENGTH = 500;

/** The icons the extension bundles, by the folder they are in: one read for the extension host */
let bundled: { root: string; icons: BundledIcons } | undefined;

/** The icon `<kind>:<value>` keys of the last plan, and the plan: the icons of a search are drawn from the same settings */
let lastPlan: { key: string; copyOf: (target: string) => FileCopy | undefined; hash: string } | undefined;

/** The svg file names of a folder without `.svg` and without the dark variants (`_dark`), which go with their icon */
const iconNames = (folders: string[]): string[] => {
  const names = new Map<string, string>();
  for (const folder of folders) {
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder)) {
      if (!file.endsWith('.svg')) continue;
      const name = file.slice(0, -'.svg'.length);
      if (!name.endsWith('_dark')) names.set(name.toLowerCase(), name);
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
};

/** What a row of the page has: the icon is a bundled one (`ok`), a name no bundled icon has, or a missing svg file */
type RowState = 'missing' | 'ok' | 'unknown';

export const ASSOCIATION_KINDS = ['files', 'folders', 'languages'] as const;
export type AssociationKind = (typeof ASSOCIATION_KINDS)[number];
export type AssociationSetting = (typeof SETTINGS)[AssociationKind];
export type BundledIcons = { files: string[]; folders: string[] };
export type AssociationRow = { key: string; state: RowState; value: string };

export const isAssociationKind = (value: unknown): value is AssociationKind => ASSOCIATION_KINDS.includes(value as AssociationKind);

export const associationSetting = (kind: AssociationKind): AssociationSetting => SETTINGS[kind];

/**
 * The names of the bundled file and folder icons (`python`, `folder-src` is `src`…), those of the icon plugin and of
 * this fork, for the icons a name can be given
 * @param iconGenerator the folder of the iconGenerator submodule
 */
export const bundledIcons = (iconGenerator: string): BundledIcons => {
  if (bundled?.root === iconGenerator) return bundled.icons;
  const sources = [join(iconGenerator, 'assets', 'icons'), join(iconGenerator, '..', 'assets', 'icons')];
  const icons = {
    files: iconNames(sources.map((source) => getFilesPath(source))),
    folders: iconNames(sources.map((source) => getFoldersPath(source))),
  };
  bundled = { icons, root: iconGenerator };
  return icons;
};

/** A name given an icon: a file name or `*.ext`, a folder name, a language id. Undefined: not one */
export const associationKey = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const key = value.trim();
  return key && key.length <= MAX_LENGTH && !/[\n\r]/.test(key) ? key : undefined;
};

/**
 * The icon given to a name as the setting keeps it: the real name of a bundled icon typed in any case, or the path of an
 * svg file (absolute or from `~`, the generator has no folder to read a relative one from). Undefined: not one.
 */
export const associationValue = (kind: AssociationKind, value: unknown, icons: BundledIcons): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const typed = value.trim();
  if (!typed || typed.length > MAX_LENGTH || /[\n\r]/.test(typed)) return undefined;
  if (isCustomIconPath(typed)) return resolveCustomIconPath(typed) ? typed : undefined;
  const lower = typed.toLowerCase();
  return (kind === 'folders' ? icons.folders : icons.files).find((name) => name.toLowerCase() === lower);
};

/**
 * The setting once a name is given an icon, or none (`value` undefined). Another spelling of the name is replaced:
 * VS Code compares file and folder names in lower case, so two of them would be one entry. Language ids are compared
 * as they are, as VS Code does.
 * @param previous a name the row had before, removed (a renamed row)
 */
export const withAssociation = (
  kind: AssociationKind,
  current: IconAssociations | undefined,
  key: string,
  value: string | undefined,
  previous?: string,
): IconAssociations => {
  const same = (name: string) => (kind === 'languages' ? name.trim() === key : normalizeName(name.trim()) === normalizeName(key));
  const kept = Object.entries(current ?? {}).filter(([name]) => name !== previous && !same(name));
  return Object.fromEntries(value === undefined ? kept : [...kept, [key, value]]);
};

/** The rows of a setting for the page, by name */
export const associationRows = (kind: AssociationKind, current: IconAssociations | undefined, icons: BundledIcons): AssociationRow[] =>
  Object.entries(current ?? {})
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([key, value]): AssociationRow => {
      let state: RowState = 'ok';
      if (isCustomIconPath(value)) state = findCustomIcon(value) ? 'ok' : 'missing';
      else if (!associationValue(kind, value, icons)) state = 'unknown';
      return { key, state, value };
    })
    .sort((a, b) => a.key.localeCompare(b.key, 'en', { sensitivity: 'base' }));

/**
 * Icons as the theme of the settings draws them, as `data:` URIs: bundled icons by name (the dark variant on a dark
 * theme, when there is one) and the svg files of the settings. The theme is planned in memory, without writing a file,
 * and kept for the next request with the same settings. An icon the plan has no file for gets `null`: a name no
 * bundled icon has, or an svg file not in the settings (only the files the settings point to are read).
 */
export const drawIcons = async (
  settings: Partial<AtomConfig>,
  requests: Array<{ kind: AssociationKind; value: string }>,
  options: { light: boolean; paths: GeneratorPaths },
): Promise<Record<string, string | null>> => {
  const planKey = JSON.stringify([settings, options.paths]);
  if (lastPlan?.key !== planKey) {
    const generator = new IconThemeGenerator(settings, options.paths);
    lastPlan = { copyOf: generator.preview().copyOf, hash: getFileConfigHash(generator.atomConfig), key: planKey };
  }
  const { copyOf, hash } = lastPlan;

  const draw = async ({ kind, value }: { kind: AssociationKind; value: string }): Promise<string | null> => {
    const folder = kind === 'folders' ? getFoldersPath(options.paths.dist) : getFilesPath(options.paths.dist);
    // a bundled icon by its real name: the svg file names are case-sensitive on Linux
    const name = isCustomIconPath(value) ? undefined : associationValue(kind, value, bundledIcons(options.paths.iconGenerator));
    if (!name && !isCustomIconPath(value)) return null;
    const files = name
      ? [...(options.light ? [] : [`${name}_dark`]), name].map((file) => hashedIconName(`${file}.svg`, hash))
      : [`${getCustomIconName(value)}${hash}.svg`];
    const copy = files.map((file) => copyOf(join(folder, file))).find(Boolean);
    if (!copy) return null;
    try {
      const svg = copy.change(await readFile(copy.source, 'utf8'));
      return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    } catch {
      return null;
    }
  };

  const drawn = await Promise.all(requests.map(async (request) => [`${request.kind}:${request.value}`, await draw(request)] as const));
  return Object.fromEntries(drawn);
};
