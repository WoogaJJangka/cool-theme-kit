/**
 * Mix other product icon themes into Cool Islands Icons, the way the icon layers mix other icon themes into Cool Icons:
 *   - `productIconThemeLayers`: other installed product icon themes, each `fill` (only the ids Cool Islands Icons has no
 *     icon for, which VS Code draws with its own codicons) or `override` (every id the theme has an icon for) or `off`.
 *   - `productIconByName`: icon ids or globs of them (`debug-*`) -> the theme giving their icon, whatever the layers.
 * From the strongest to the weakest: by name (a later entry wins) > override layers (the first listed wins) > Cool Islands
 * Icons > fill layers (the first listed wins). The fonts of the other themes are copied next to the generated theme.
 * Cool Material Icons of this extension is a layer by its own id; its earlier id is the theme of the original Atom
 * Material Icons (see findProductTheme).
 */
import { EARLIER_MATERIAL_PRODUCT_THEME_ID, MATERIAL_PRODUCT_THEME_ID } from 'src/helpers/constants';
import { compareCodeUnits } from 'src/helpers/utils';

import { DISTINCT_ICONS } from './distinctIcons';

const MODES = new Set<unknown>(['fill', 'off', 'override']);

const globPattern = (glob: string) =>
  new RegExp(`^${glob.replaceAll(/[$()+.[\\\]^{|}]/g, String.raw`\$&`).replaceAll('*', '.*').replaceAll('?', '.')}$`);

/** A file name a font may take in the generated folder */
const safeName = (text: string) => text.replaceAll(/[^\w.-]+/g, '_');

/**
 * The icons of VS Code with a default of their own (`registerIcon(id, Codicon.x)`), for the ids Cool Islands Icons has
 * an icon for: VS Code draws the activity bar with these, and a theme without the id gets the icon of its default. So a
 * theme mixed over Cool Islands Icons with only `files` gives the explorer its `files` icon too, as it would alone
 * (Cool Material Icons gave every other icon but the activity bar stayed Islands, 2026-11-29). Read from the
 * `registerIcon` calls of VS Code 1.148 (workbench.desktop.main.js).
 */
const ICON_DEFAULTS: Readonly<Record<string, string>> = {
  'accounts-view-bar-icon': 'account',
  'debug-console-view-icon': 'debug-console',
  'explorer-view-icon': 'files',
  'extensions-view-icon': 'extensions',
  'markers-view-icon': 'warning',
  'outline-view-icon': 'symbol-class',
  'output-view-icon': 'output',
  'run-view-icon': 'debug-alt',
  'search-view-icon': 'search-large',
  'settings-view-bar-icon': 'settings-gear',
  'source-control-view-icon': 'source-control',
  'terminal-view-icon': 'terminal',
  'test-view-icon': 'beaker',
  'timeline-view-icon': 'history',
};

/**
 * The icon a theme gives an id as VS Code finds it: its own, else the one of the default of the id
 * @returns the id of the theme's definition, or undefined when the theme has none
 */
const resolveProductIcon = (definitions: Record<string, unknown>, icon: string): string | undefined => {
  let id: string | undefined = icon;
  for (let depth = 0; id && depth < 4; depth++, id = ICON_DEFAULTS[id]) {
    if (Object.hasOwn(definitions, id)) return id;
  }
  return undefined;
};

/** The ids a theme gives an icon to, each with the id of its definition: its own ids and the ids that default to them */
const shownIcons = (theme: ProductIconTheme): Array<[icon: string, source: string]> => {
  const own = Object.keys(theme.iconDefinitions).map((icon): [string, string] => [icon, icon]);
  const derived = Object.keys(ICON_DEFAULTS).flatMap((icon): Array<[string, string]> => {
    if (Object.hasOwn(theme.iconDefinitions, icon)) return [];
    const source = resolveProductIcon(theme.iconDefinitions, icon);
    return source ? [[icon, source]] : [];
  });
  return [...own, ...derived];
};

const sameDefinition = (one?: ProductIconDefinition, other?: ProductIconDefinition) =>
  one !== undefined && other !== undefined && one.fontCharacter === other.fontCharacter && one.fontId === other.fontId;

/**
 * A pair that must look different (`open-preview`/`preview`, fork issue #108) the mix draws with one character: the
 * variant takes the first different icon below (the layers in their order, Cool Islands Icons between them), else VS
 * Code draws its codicon. A name of the user stays as it is.
 * @param below the icon each theme gives an id, from the strongest to the weakest
 */
const keepPairsDistinct = (
  iconDefinitions: Record<string, ProductIconDefinition>,
  below: Array<(icon: string) => ProductIconDefinition | undefined>,
  named: (icon: string) => boolean,
) => {
  for (const [icon, variant] of DISTINCT_ICONS) {
    const shown = iconDefinitions[icon];
    if (!sameDefinition(shown, iconDefinitions[variant]) || named(variant)) continue;
    let other: ProductIconDefinition | undefined;
    for (const find of below) {
      other = find(variant);
      if (other && !sameDefinition(other, shown)) break;
      other = undefined;
    }
    if (other) iconDefinitions[variant] = other;
    else delete iconDefinitions[variant];
  }
};

export type ProductLayerMode = 'fill' | 'off' | 'override';
export type ProductIconLayer = string | { mode?: ProductLayerMode; theme: string };
export type NormalizedProductLayer = { mode: ProductLayerMode; theme: string };

export type ProductFont = { id: string; src: Array<{ format: string; path: string }>; style?: string; weight?: string };
export type ProductIconDefinition = { fontCharacter: string; fontId?: string };
export type ProductIconTheme = { fonts: ProductFont[]; iconDefinitions: Record<string, ProductIconDefinition> };

/** A product icon theme read from its file: the paths of its fonts are absolute */
export type ReadProductTheme = ProductIconTheme & { id: string };

export type MixedProductLayer = { layer: NormalizedProductLayer; theme: ReadProductTheme };
export type MixedProductName = { matches: (id: string) => boolean; theme: ReadProductTheme };

/** A font of another theme to copy next to the generated theme */
export type FontCopy = { from: string; to: string };

export const normalizeProductLayers = (layers: unknown): NormalizedProductLayer[] => {
  if (!Array.isArray(layers)) return [];
  const seen = new Set<string>();
  const result: NormalizedProductLayer[] = [];
  for (const layer of layers as unknown[]) {
    const object = layer && typeof layer === 'object' ? (layer as Record<string, unknown>) : undefined;
    const theme = typeof layer === 'string' ? layer.trim() : (typeof object?.theme === 'string' ? object.theme.trim() : '');
    if (!theme || seen.has(theme)) continue;
    seen.add(theme);
    result.push({ mode: MODES.has(object?.mode) ? (object?.mode as ProductLayerMode) : 'fill', theme });
  }
  return result;
};

/** The layers as the setting stores them: a plain id for `fill` */
export const serializeProductLayers = (layers: NormalizedProductLayer[]): ProductIconLayer[] =>
  layers.map((layer) => (layer.mode === 'fill' ? layer.theme : { ...layer }));

/** The valid entries of `productIconByName`, in their order */
export const normalizeProductByName = (byName: unknown): Array<{ key: string; matches: (id: string) => boolean; theme: string }> => {
  if (!byName || typeof byName !== 'object' || Array.isArray(byName)) return [];
  return Object.entries(byName as Record<string, unknown>).flatMap(([key, theme]) => {
    const pattern = key.trim();
    const id = typeof theme === 'string' ? theme.trim() : '';
    if (!pattern || !id || !/^[\w*?.-]+$/.test(pattern)) return [];
    const regex = globPattern(pattern);
    return [{ key: pattern, matches: (icon: string) => regex.test(icon), theme: id }];
  });
};

/**
 * The installed theme a layer or a name of the settings gives by its id, the way VS Code finds the theme of
 * `workbench.productIconTheme`: the earlier id of Cool Material Icons is the theme of the original Atom Material Icons
 * when it is installed, and Cool Material Icons, under that id, while no installed extension contributes it (the
 * settings written before Cool Material Icons had its own id).
 * @param installed the themes that can be mixed in: Cool Material Icons by its own id, not by the earlier one
 */
export const findProductTheme = <T extends { id: string }>(installed: T[], id: string): T | undefined => {
  const theme = installed.find((item) => item.id === id);
  if (theme || id !== EARLIER_MATERIAL_PRODUCT_THEME_ID) return theme;
  const own = installed.find((item) => item.id === MATERIAL_PRODUCT_THEME_ID);
  return own && { ...own, id };
};

/** Ids of the installed product icon themes the settings mix in */
export const usedProductThemeIds = (layers: unknown, byName: unknown): string[] => {
  const ids = normalizeProductLayers(layers)
    .filter((layer) => layer.mode !== 'off')
    .map((layer) => layer.theme);
  for (const { theme } of normalizeProductByName(byName)) ids.push(theme);
  return [...new Set(ids)].sort(compareCodeUnits);
};

/**
 * @param base Cool Islands Icons as written in dist/ (its font first: the definitions without `fontId` use it)
 * @param folder the folder of the copied fonts, relative to the generated theme (`layers/product`)
 * @returns the mixed theme, and the fonts of the other themes to copy (`to` is relative to the generated theme)
 */
export const mixProductTheme = (
  base: ProductIconTheme,
  layers: MixedProductLayer[],
  byName: MixedProductName[],
  folder = 'layers/product',
): { copies: FontCopy[]; theme: ProductIconTheme } => {
  const fonts = [...base.fonts];
  const copies: FontCopy[] = [];
  const added = new Set<string>();

  // the fonts of a theme, once, with ids of their own
  const fontId = (theme: ReadProductTheme, id: string | undefined) => {
    const key = safeName(theme.id);
    const source = theme.fonts.find((font) => font.id === id) ?? theme.fonts[0];
    if (!source) return;
    const ownId = `${key}-${safeName(source.id)}`;
    if (!added.has(ownId)) {
      added.add(ownId);
      const sources = source.src.map((item) => {
        const to = `${folder}/${key}/${safeName(item.path.split(/[/\\]/).at(-1) ?? 'font')}`;
        copies.push({ from: item.path, to });
        return { format: item.format, path: `./${to}` };
      });
      fonts.push({ id: ownId, src: sources, style: source.style ?? 'normal', weight: source.weight ?? 'normal' });
    }
    return ownId;
  };
  const definition = (theme: ReadProductTheme, icon: string): ProductIconDefinition | undefined => {
    const source = theme.iconDefinitions[icon];
    if (!source || typeof source.fontCharacter !== 'string') return undefined;
    const id = fontId(theme, source.fontId);
    return id ? { fontCharacter: source.fontCharacter, fontId: id } : undefined;
  };

  const iconDefinitions = { ...base.iconDefinitions };
  const active = layers.filter(({ layer }) => layer.mode !== 'off');
  for (const { layer, theme } of active) {
    if (layer.mode !== 'fill') continue;
    for (const [icon, source] of shownIcons(theme)) {
      // an icon VS Code finds in the mix already (the base's own, or the one of its default) is not filled
      if (resolveProductIcon(iconDefinitions, icon)) continue;
      const value = definition(theme, source);
      if (value) iconDefinitions[icon] = value;
    }
  }
  for (const { layer, theme } of [...active].reverse()) {
    if (layer.mode !== 'override') continue;
    for (const [icon, source] of shownIcons(theme)) {
      const value = definition(theme, source);
      if (value) iconDefinitions[icon] = value;
    }
  }
  for (const { matches, theme } of byName) {
    for (const [icon, source] of shownIcons(theme)) {
      // a name given for `files` gives the explorer of the activity bar (`explorer-view-icon`) too
      const fallback = ICON_DEFAULTS[icon];
      if (!matches(icon) && !(fallback && matches(fallback))) continue;
      const value = definition(theme, source);
      if (value) iconDefinitions[icon] = value;
    }
  }

  const of = (mode: ProductLayerMode) =>
    active.filter(({ layer }) => layer.mode === mode).map(({ theme }) => (icon: string) => definition(theme, icon));
  keepPairsDistinct(
    iconDefinitions,
    [...of('override'), (icon) => base.iconDefinitions[icon], ...of('fill')],
    (icon) => byName.some(({ matches }) => matches(icon)),
  );

  return { copies, theme: { fonts, iconDefinitions } };
};

export { ICON_DEFAULTS, resolveProductIcon };
