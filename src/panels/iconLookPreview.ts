import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { FolderTheme, IconStyle } from 'src/@types/config';
import { ICON_THEME_ID, JSON_FILE_NAME } from 'src/helpers/constants';
import { ThemePreview } from 'src/helpers/themePreview';
import { IconThemeGenerator } from 'src/icons/generators/IconThemeGenerator';

import type { AtomConfig } from 'src/@types/config';
import type { LanguageLookup } from 'src/helpers/themeLayers';
import type { GeneratorPaths } from 'src/icons/generators/IconThemeGenerator';

const COLOR = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
const STYLES = new Set<unknown>(Object.values(IconStyle));
const FOLDER_THEMES = new Set<unknown>(Object.values(FolderTheme));

/** A share between 0 and 1, to the hundredth */
const share = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? Math.round(value * 100) / 100 : undefined;

/** The settings of the page of the file icons: changed on the page as a draft, with a preview, and applied together */
export const ICON_LOOK_KEYS = ['iconStyle', 'roleMarks', 'folderTheme', 'folderColor', 'opacity', 'saturation', 'monochrome', 'monochromeColor'] as const;
export type IconLookKey = (typeof ICON_LOOK_KEYS)[number];
export type IconLook = Pick<AtomConfig, IconLookKey>;

/** The names of the preview: files of common kinds, files with the mark of a role, folders with and without an icon of their own */
export const PREVIEW_NAMES = [
  'main.py',
  '__init__.py',
  'app.ts',
  'index.html',
  'styles.css',
  'README.md',
  'package.json',
  'Dockerfile',
  '.gitignore',
  'src/',
  'tests/',
  'docs/',
  'node_modules/',
  'notes/',
];

/** The names drawn on the card of each style */
export const STYLE_NAMES = ['main.py', 'app.ts', 'index.html', 'package.json', 'src/', 'notes/'];

/** A draft the page sends: the settings of the page it has with a valid value, the others left out */
export const normalizeIconDraft = (value: unknown): Partial<IconLook> => {
  if (!value || typeof value !== 'object') return {};
  const given = value as Record<string, unknown>;
  const draft: Partial<IconLook> = {};
  if (STYLES.has(given.iconStyle)) draft.iconStyle = given.iconStyle as IconStyle;
  if (typeof given.roleMarks === 'boolean') draft.roleMarks = given.roleMarks;
  if (FOLDER_THEMES.has(given.folderTheme)) draft.folderTheme = given.folderTheme as FolderTheme;
  if (typeof given.folderColor === 'string' && COLOR.test(given.folderColor)) draft.folderColor = given.folderColor.toLowerCase();
  const opacity = share(given.opacity);
  if (opacity !== undefined) draft.opacity = opacity;
  const saturation = share(given.saturation);
  if (saturation !== undefined) draft.saturation = saturation;
  if (typeof given.monochrome === 'boolean') draft.monochrome = given.monochrome;
  if (typeof given.monochromeColor === 'string' && COLOR.test(given.monochromeColor)) draft.monochromeColor = given.monochromeColor.toLowerCase();
  return draft;
};

export type DrawOptions = {
  /** the folder of this extension: the icons of the theme are inside it */
  extensionPath: string;
  languages: LanguageLookup;
  /** whether the selected color theme is light: the icons with a light variant use it */
  light: boolean;
  paths: GeneratorPaths;
};

/**
 * The icons the theme made from these settings gives the names, as `data:` URIs of the svg files it would write: the
 * generator makes the theme json and the plan of its files in memory (tens of milliseconds), and only the icons of the
 * names are read. The other themes are not mixed in. A name without an icon gets `null`.
 */
export const drawNames = async (settings: Partial<AtomConfig>, names: string[], options: DrawOptions): Promise<Map<string, string | null>> => {
  const { copyOf, json } = new IconThemeGenerator(settings, options.paths).preview();
  const theme = new ThemePreview({ extensionPath: options.extensionPath, id: ICON_THEME_ID, path: join(options.paths.dist, JSON_FILE_NAME) }, options.languages, json);

  const draw = async (name: string): Promise<string | null> => {
    const icon = theme.icon(name, options.light);
    const copy = icon?.kind === 'image' ? copyOf(resolve(icon.path)) : undefined;
    if (!copy) return null;
    try {
      const svg = copy.change(await readFile(copy.source, 'utf8'));
      return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    } catch {
      return null;
    }
  };
  return new Map(await Promise.all(names.map(async (name) => [name, await draw(name)] as const)));
};

export type IconLookPreview = {
  /** each name of the preview, with its icon now and its icon once the draft is applied */
  rows: Array<{ current: string | null; draft: string | null; name: string }>;
  /** the names of the cards of the styles, with their icon in each style (the draft otherwise) */
  styles: Record<string, Array<{ name: string; src: string | null }>>;
};

/**
 * The preview of the page of the file icons: the icons now, with the draft, and in each style. A theme is made once
 * for each set of settings, one after the other: the extension host is never held for more than one of them.
 * @param current every setting of the icons as the theme is generated now
 * @param draft the settings the page changes
 */
export const iconLookPreview = async (current: Partial<AtomConfig>, draft: Partial<IconLook>, options: DrawOptions): Promise<IconLookPreview> => {
  const settings = { ...current, ...draft };
  const all = [...new Set([...PREVIEW_NAMES, ...STYLE_NAMES])];
  const drafted = await drawNames(settings, all, options);
  const now = Object.keys(draft).length === 0 ? drafted : await drawNames(current, PREVIEW_NAMES, options);

  const styles: IconLookPreview['styles'] = {};
  for (const style of Object.values(IconStyle)) {
    const icons = style === settings.iconStyle ? drafted : await drawNames({ ...settings, iconStyle: style }, STYLE_NAMES, options);
    styles[style] = STYLE_NAMES.map((name) => ({ name, src: icons.get(name) ?? null }));
  }

  return {
    rows: PREVIEW_NAMES.map((name) => ({ current: now.get(name) ?? null, draft: drafted.get(name) ?? null, name })),
    styles,
  };
};
