import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MATERIAL_PRODUCT_THEME_ID } from 'src/helpers/constants';
import { ThemeLayerGenerator } from 'src/icons/generators/ThemeLayerGenerator';
import { productMixerState } from 'src/panels/productMixerState';
import { DISTINCT_ICONS, withoutSharedVariants } from 'src/productIcons/distinctIcons';
import { ISLANDS_FONT_FILE, ISLANDS_FONT_ID, ISLANDS_PRODUCT_DIST_FILE, ISLANDS_PRODUCT_FILE } from 'src/productIcons/islandsProductTheme';
import { JETBRAINS_ICONS } from 'src/productIcons/jetbrainsMap';
import { ProductIconGenerator, readProductTheme } from 'src/productIcons/ProductIconGenerator';
import {
  mixProductTheme,
  normalizeProductByName,
  normalizeProductLayers,
  resolveProductIcon,
  serializeProductLayers,
  usedProductThemeIds,
} from 'src/productIcons/productIconLayers';

import { codePoint, readGlyphs } from '../mocks/fontGlyphs';

import type { ProductIconTheme, ReadProductTheme } from 'src/productIcons/productIconLayers';

const root = join(__dirname, '..', '..');

const base: ProductIconTheme = {
  fonts: [{ id: 'cool-islands-icons', src: [{ format: 'woff', path: '../productIcons/cool-islands-icons.woff' }] }],
  iconDefinitions: { close: { fontCharacter: '\\e001' }, files: { fontCharacter: '\\e002' } },
};
const fluent: ReadProductTheme = {
  fonts: [{ id: 'fluent', src: [{ format: 'woff2', path: '/ext/fluent/fluent.woff2' }] }],
  iconDefinitions: { 'debug-start': { fontCharacter: '\\f001' }, 'debug-stop': { fontCharacter: '\\f002' }, files: { fontCharacter: '\\f003' } },
  id: 'fluent-icons',
};
const carbon: ReadProductTheme = {
  fonts: [{ id: 'a', src: [{ format: 'woff', path: '/ext/carbon/a.woff' }] }, { id: 'b', src: [{ format: 'woff', path: '/ext/carbon/b.woff' }] }],
  iconDefinitions: { 'debug-start': { fontCharacter: '\\c001', fontId: 'b' }, files: { fontCharacter: '\\c002' } },
  id: 'carbon-product-icons',
};

describe('product icon layers', () => {
  it('reads the settings', () => {
    assert.deepEqual(normalizeProductLayers(['fluent-icons', { mode: 'override', theme: ' carbon ' }, 'fluent-icons', { mode: 'nope', theme: 'x' }, 4]), [
      { mode: 'fill', theme: 'fluent-icons' },
      { mode: 'override', theme: 'carbon' },
      { mode: 'fill', theme: 'x' },
    ]);
    assert.deepEqual(serializeProductLayers(normalizeProductLayers(['a', { mode: 'off', theme: 'b' }])), ['a', { mode: 'off', theme: 'b' }]);
    const byName = normalizeProductByName({ 'bad key!': 'a', 'debug-*': ' fluent-icons ', files: '' });
    assert.deepEqual(byName.map(({ key, theme }) => ({ key, theme })), [{ key: 'debug-*', theme: 'fluent-icons' }]);
    assert.ok(byName[0].matches('debug-stop') && !byName[0].matches('files'));
    assert.deepEqual(usedProductThemeIds([{ mode: 'off', theme: 'off' }, 'b'], { 'debug-*': 'a' }), ['a', 'b']);
  });

  it('fills the icons Cool Islands Icons has none for, with the fonts of the theme copied', () => {
    const { copies, theme } = mixProductTheme(base, [{ layer: { mode: 'fill', theme: 'fluent-icons' }, theme: fluent }], []);
    assert.deepEqual(theme.iconDefinitions.files, base.iconDefinitions.files);
    assert.deepEqual(theme.iconDefinitions['debug-stop'], { fontCharacter: '\\f002', fontId: 'fluent-icons-fluent' });
    // the font of Cool Islands Icons stays first: the definitions without a fontId use it
    assert.deepEqual(theme.fonts.map((font) => font.id), ['cool-islands-icons', 'fluent-icons-fluent']);
    assert.deepEqual(theme.fonts[1].src, [{ format: 'woff2', path: './layers/product/fluent-icons/fluent.woff2' }]);
    assert.deepEqual(copies, [{ from: '/ext/fluent/fluent.woff2', to: 'layers/product/fluent-icons/fluent.woff2' }]);
  });

  it('lets override layers win, the first listed over the next, and names over every layer', () => {
    const layers = [
      { layer: { mode: 'override' as const, theme: 'carbon-product-icons' }, theme: carbon },
      { layer: { mode: 'override' as const, theme: 'fluent-icons' }, theme: fluent },
    ];
    const { theme } = mixProductTheme(base, layers, []);
    assert.deepEqual(theme.iconDefinitions.files, { fontCharacter: '\\c002', fontId: 'carbon-product-icons-a' });
    assert.deepEqual(theme.iconDefinitions['debug-start'], { fontCharacter: '\\c001', fontId: 'carbon-product-icons-b' });
    assert.deepEqual(theme.iconDefinitions['debug-stop'], { fontCharacter: '\\f002', fontId: 'fluent-icons-fluent' });
    assert.deepEqual(theme.iconDefinitions.close, base.iconDefinitions.close);

    const named = mixProductTheme(base, layers, [{ matches: (id) => id.startsWith('debug-'), theme: fluent }]).theme;
    assert.deepEqual(named.iconDefinitions['debug-start'], { fontCharacter: '\\f001', fontId: 'fluent-icons-fluent' });
    assert.deepEqual(named.iconDefinitions.files, { fontCharacter: '\\c002', fontId: 'carbon-product-icons-a' });
  });

  it('gives the ids of the activity bar the icon of their default, as VS Code finds it in a theme alone', () => {
    // Cool Islands Icons has explorer-view-icon; the other theme only files, which VS Code shows for it
    const islands: ProductIconTheme = {
      ...base,
      iconDefinitions: { ...base.iconDefinitions, 'explorer-view-icon': { fontCharacter: '\\e003' }, 'search-view-icon': { fontCharacter: '\\e004' } },
    };
    const override = mixProductTheme(islands, [{ layer: { mode: 'override', theme: 'carbon-product-icons' }, theme: carbon }], []).theme;
    assert.deepEqual(override.iconDefinitions['explorer-view-icon'], { fontCharacter: '\\c002', fontId: 'carbon-product-icons-a' });
    // carbon has no search-large: the Islands icon stays
    assert.deepEqual(override.iconDefinitions['search-view-icon'], { fontCharacter: '\\e004' });

    // a fill layer does not take the ids the base shows
    const fill = mixProductTheme(islands, [{ layer: { mode: 'fill', theme: 'carbon-product-icons' }, theme: carbon }], []).theme;
    assert.deepEqual(fill.iconDefinitions['explorer-view-icon'], { fontCharacter: '\\e003' });
    // nor an id whose default the base has: VS Code shows the base's files for it
    const plain = mixProductTheme(base, [{ layer: { mode: 'fill', theme: 'x' }, theme: { ...carbon, iconDefinitions: { 'explorer-view-icon': { fontCharacter: '\\c009' } }, id: 'x' } }], []).theme;
    assert.equal(plain.iconDefinitions['explorer-view-icon'], undefined);

    // a name given for files gives the explorer too
    const named = mixProductTheme(islands, [], [{ matches: (id) => id === 'files', theme: fluent }]).theme;
    assert.deepEqual(named.iconDefinitions['explorer-view-icon'], { fontCharacter: '\\f003', fontId: 'fluent-icons-fluent' });
    assert.equal(resolveProductIcon(islands.iconDefinitions, 'run-view-icon'), undefined);
    assert.equal(resolveProductIcon(fluent.iconDefinitions, 'explorer-view-icon'), 'files');
  });

  describe('pairs that must look different (fork issue #108)', () => {
    const one = { fontCharacter: '\\f100' };
    // draws Open Preview to the Side and Open as Preview with one character, as Cool Material Icons did
    const same: ReadProductTheme = { ...fluent, iconDefinitions: { 'open-preview': one, preview: one, bell: one, 'bell-dot': one } };
    const islands: ProductIconTheme = { ...base, iconDefinitions: { 'open-preview': { fontCharacter: '\\e010' }, preview: { fontCharacter: '\\e011' } } };

    it('gives the variant the icon of a lower layer, else the codicon', () => {
      const { theme } = mixProductTheme(islands, [{ layer: { mode: 'override', theme: 'fluent-icons' }, theme: same }], []);
      assert.deepEqual(theme.iconDefinitions['open-preview'], { fontCharacter: '\\f100', fontId: 'fluent-icons-fluent' });
      assert.deepEqual(theme.iconDefinitions.preview, { fontCharacter: '\\e011' });
      // Cool Islands Icons draws no bell-dot: VS Code draws its codicon
      assert.deepEqual(theme.iconDefinitions.bell, { fontCharacter: '\\f100', fontId: 'fluent-icons-fluent' });
      assert.equal(theme.iconDefinitions['bell-dot'], undefined);

      // a fill layer below Cool Islands Icons draws the bell with a dot
      const dots: ReadProductTheme = { ...carbon, iconDefinitions: { 'bell-dot': { fontCharacter: '\\c010' } } };
      const filled = mixProductTheme(islands, [
        { layer: { mode: 'override', theme: 'fluent-icons' }, theme: same },
        { layer: { mode: 'fill', theme: 'carbon-product-icons' }, theme: dots },
      ], []).theme;
      assert.deepEqual(filled.iconDefinitions['bell-dot'], { fontCharacter: '\\c010', fontId: 'carbon-product-icons-a' });
    });

    it('keeps a name the user gave', () => {
      const { theme } = mixProductTheme(islands, [], [{ matches: (id) => id === 'preview' || id === 'open-preview', theme: same }]);
      assert.deepEqual(theme.iconDefinitions.preview, theme.iconDefinitions['open-preview']);
    });

    it('leaves out the variants a theme draws like their base', () => {
      const definitions = { 'open-preview': 'a', preview: 'a', bell: 'b', 'bell-dot': 'c', files: 'a' };
      assert.deepEqual(withoutSharedVariants(definitions, (one, other) => one === other), { 'open-preview': 'a', bell: 'b', 'bell-dot': 'c', files: 'a' });
    });

    // the glyph outlines of the fonts we ship: two code points of Cool Material Icons drew one picture
    const glyphs = (theme: ProductIconTheme, fonts: Record<string, string>) => {
      const readers = new Map(Object.entries(fonts).map(([id, path]) => [id, readGlyphs(path)]));
      return (icon: string) => {
        const value = theme.iconDefinitions[icon];
        const font = value?.fontId ?? theme.fonts[0].id;
        return value && `${font}:${readers.get(font)?.(codePoint(value.fontCharacter))}`;
      };
    };
    const assertDistinct = (glyph: (icon: string) => string | undefined, name: string) => {
      for (const [icon, variant] of DISTINCT_ICONS) {
        const shown = glyph(icon);
        if (shown !== undefined) assert.notEqual(glyph(variant), shown, `${name}: ${icon} / ${variant}`);
      }
    };
    const islandsTheme = JSON.parse(readFileSync(join(root, 'productIcons', ISLANDS_PRODUCT_FILE), 'utf8')) as ProductIconTheme;
    const material = readProductTheme({
      extensionPath: root,
      id: MATERIAL_PRODUCT_THEME_ID,
      path: join(root, 'productIcons', 'a-file-icon-vscode-product-icon-theme.json'),
    });

    it('draws each pair with two glyphs in Cool Islands Icons and Cool Material Icons', () => {
      assertDistinct(glyphs(islandsTheme, { [ISLANDS_FONT_ID]: join(root, 'productIcons', ISLANDS_FONT_FILE) }), 'Cool Islands Icons');
      assertDistinct(glyphs(material, { [material.fonts[0].id]: material.fonts[0].src[0].path }), 'Cool Material Icons');
      // the sample of the issue: the variant left to the codicon
      assert.ok(material.iconDefinitions['open-preview'] && !material.iconDefinitions.preview);
    });

    it('draws each pair with two glyphs when Cool Material Icons is mixed over Cool Islands Icons', () => {
      const islandsBase: ProductIconTheme = { ...islandsTheme, fonts: [{ ...islandsTheme.fonts[0], src: [{ format: 'woff', path: join(root, 'productIcons', ISLANDS_FONT_FILE) }] }] };
      const { copies, theme } = mixProductTheme(islandsBase, [{ layer: { mode: 'override', theme: MATERIAL_PRODUCT_THEME_ID }, theme: material }], []);
      const fonts = Object.fromEntries(theme.fonts.map((font) => [font.id, copies.find((copy) => `./${copy.to}` === font.src[0].path)?.from ?? font.src[0].path]));
      assertDistinct(glyphs(theme, fonts), 'mixed');
      assert.equal(theme.iconDefinitions.preview.fontId, undefined, 'Open as Preview keeps the New UI icon');
    });
  });

  describe('files', () => {
    let folder: string;
    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), 'cool-product-'));
    });
    afterEach(() => rmSync(folder, { force: true, recursive: true }));

    it('reads a product icon theme with comments, its font paths made absolute', () => {
      mkdirSync(join(folder, 'theme', 'fonts'), { recursive: true });
      writeFileSync(join(folder, 'theme', 'theme.json'), `{
        // fonts next to the theme
        "fonts": [{ "id": "f", "src": [{ "path": "./fonts/f.woff", "format": "woff" }] }, { "id": 3 }],
        "iconDefinitions": { "close": { "fontCharacter": "\\\\e001" }, "bad": {}, },
      }`);
      const theme = readProductTheme({ extensionPath: folder, id: 'my-theme', path: join(folder, 'theme', 'theme.json') });
      assert.equal(theme.id, 'my-theme');
      assert.deepEqual(theme.fonts, [{ id: 'f', src: [{ format: 'woff', path: join(folder, 'theme', 'fonts', 'f.woff') }] }]);
      assert.deepEqual(Object.keys(theme.iconDefinitions), ['close']);
    });

    it('writes Cool Islands Icons to dist with the mixed fonts, and only when it changed', () => {
      const dist = join(folder, 'dist');
      mkdirSync(join(folder, 'other'));
      writeFileSync(join(folder, 'other', 'other.woff'), 'font');
      const other: ReadProductTheme = { fonts: [{ id: 'o', src: [{ format: 'woff', path: join(folder, 'other', 'other.woff') }] }], iconDefinitions: { 'not-in-islands': { fontCharacter: '\\a' } }, id: 'other' };
      const generator = new ProductIconGenerator({ dist, productIcons: join(root, 'productIcons') });

      assert.equal(generator.createJsonTheme(), true);
      assert.equal(generator.createJsonTheme(), false);
      const plain = JSON.parse(readFileSync(join(dist, ISLANDS_PRODUCT_DIST_FILE), 'utf8')) as ProductIconTheme;
      assert.deepEqual(plain.fonts[0].src, [{ format: 'woff', path: `../productIcons/${ISLANDS_FONT_FILE}` }]);

      assert.equal(generator.createJsonTheme({ byName: [], layers: [{ layer: { mode: 'fill', theme: 'other' }, theme: other }] }), true);
      assert.ok(existsSync(join(dist, 'layers', 'product', 'other', 'other.woff')));
      const mixed = JSON.parse(readFileSync(join(dist, ISLANDS_PRODUCT_DIST_FILE), 'utf8')) as ProductIconTheme;
      assert.deepEqual(mixed.iconDefinitions['not-in-islands'], { fontCharacter: '\\a', fontId: 'other-o' });

      // a theme no longer mixed in leaves no font behind
      assert.equal(generator.createJsonTheme(), true);
      assert.equal(existsSync(join(dist, 'layers', 'product', 'other')), false);
    });

    // found by the smoke test with other extensions: the icon theme cleaned dist/layers without looking at folders,
    // failed with EISDIR on layers/product and never regenerated again
    it('keeps the product icon fonts when the icon theme cleans its mixed icons', () => {
      const dist = join(folder, 'dist');
      mkdirSync(join(dist, 'layers', 'product', 'fluent-icons'), { recursive: true });
      writeFileSync(join(dist, 'layers', 'product', 'fluent-icons', 'fluent.woff2'), 'font');
      writeFileSync(join(dist, 'layers', 'old~abc.svg'), '<svg/>');
      writeFileSync(join(dist, 'layers', 'kept~abc.svg'), '<svg/>');

      assert.doesNotThrow(() => ThemeLayerGenerator.clean(dist, new Set(['kept~abc.svg'])));
      assert.equal(existsSync(join(dist, 'layers', 'old~abc.svg')), false);
      assert.ok(existsSync(join(dist, 'layers', 'kept~abc.svg')));
      assert.ok(existsSync(join(dist, 'layers', 'product', 'fluent-icons', 'fluent.woff2')));

      assert.doesNotThrow(() => ThemeLayerGenerator.clean(dist));
      assert.ok(existsSync(join(dist, 'layers', 'product', 'fluent-icons', 'fluent.woff2')));
    });

    it('previews the result, Cool Islands Icons and each mixed theme for the Product icons tab', () => {
      writeFileSync(join(folder, 'other.json'), JSON.stringify({ fonts: [{ id: 'o', src: [{ format: 'woff', path: './o.woff' }] }], iconDefinitions: { files: { fontCharacter: '\\41' } } }));
      const installed = [{ extensionPath: folder, id: 'other', label: 'Other Icons', path: join(folder, 'other.json') }];
      const other = readProductTheme(installed[0]);
      const state = productMixerState({
        byName: { files: 'other' },
        distPath: join(folder, 'dist'),
        generator: new ProductIconGenerator({ dist: join(folder, 'dist'), productIcons: join(root, 'productIcons') }),
        installed,
        labels: { base: 'Cool Islands Icons', result: 'Result' },
        layers: [],
        mix: { byName: [{ matches: (id) => id === 'files', theme: other }], layers: [] },
      });
      assert.deepEqual(state.columns.map((column) => column.id), ['result', 'base', 'other']);
      const [result, islands, otherColumn] = state.columns;
      // the activity bar is drawn with explorer-view-icon: a name given for files gives it too, a theme without it gives its files icon
      assert.deepEqual(result.glyphs['explorer-view-icon'], { character: 'A', font: 'p-result-other-o' });
      assert.equal(otherColumn.glyphs['explorer-view-icon']?.character, 'A');
      assert.ok(islands.glyphs['explorer-view-icon']?.font === 'p-base-cool-islands-icons');
      // ids Cool Islands Icons does not map keep the VS Code icon
      assert.equal(islands.glyphs['accounts-view-bar-icon'] !== undefined, true);
      const font = state.fonts.find((item) => item.key === 'p-result-other-o');
      assert.deepEqual(font?.sources, [{ format: 'woff', path: join(folder, 'dist', 'layers', 'product', 'other', 'o.woff') }]);
    });
  });
});

describe('Cool Islands Icons', () => {
  const theme = JSON.parse(readFileSync(join(root, 'productIcons', ISLANDS_PRODUCT_FILE), 'utf8')) as ProductIconTheme;

  it('has a glyph of the New UI font for every id of the map', () => {
    assert.ok(existsSync(join(root, 'productIcons', ISLANDS_FONT_FILE)));
    assert.deepEqual(theme.fonts.map((font) => font.src), [[{ format: 'woff', path: `./${ISLANDS_FONT_FILE}` }]]);
    assert.deepEqual(Object.keys(theme.iconDefinitions).sort(), Object.keys(JETBRAINS_ICONS).sort());
    // the ids of one New UI icon share its glyph, and different icons have different glyphs
    const byIcon = new Map<string, string>();
    for (const [id, icon] of Object.entries(JETBRAINS_ICONS)) {
      const character = theme.iconDefinitions[id].fontCharacter;
      assert.match(character, /^\\[\da-f]{4}$/, id);
      if (byIcon.has(icon)) assert.equal(character, byIcon.get(icon), id);
      byIcon.set(icon, character);
    }
    assert.equal(new Set(byIcon.values()).size, byIcon.size);
  });

  it('draws the icons VS Code spins with round icons', () => {
    // `~spin` turns the glyph around its middle: "Detecting Kernels" and `$(sync~spin)` spun the down arrow of
    // vcs/update. `notebook-state-executing` falls back to `sync`.
    const round = new Set(['general/refresh', 'general/settings']);
    for (const id of ['sync', 'loading', 'gear', 'refresh', 'notebook-state-executing']) {
      const icon = JETBRAINS_ICONS[id];
      if (icon !== undefined) assert.ok(round.has(icon), `${id}: ${icon}`);
    }
  });
});
