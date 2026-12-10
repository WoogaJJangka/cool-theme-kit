import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeLayers } from 'src/helpers/themeLayers';
import { EDITOR_FONT_FAMILY, UI_FONT_FAMILY } from 'src/helpers/fonts';
import { initI18next } from 'src/i18n/i18next';
import { ThemeMixerPanel } from 'src/panels/ThemeMixerPanel';
import { normalizeProductLayers } from 'src/productIcons/productIconLayers';
import { forgetInstalledColorThemes } from 'src/services/ColorThemeService';
import { configService } from 'src/services/ConfigService';
import { forgetInstalledProductThemes } from 'src/services/ProductIconService';
import { ACCENT_PRESETS } from 'src/themes/accent';
import { normalizeColorLayers } from 'src/themes/colorLayers';

import { MixerPage } from '../mocks/mixerPage';
import { testState, workspace } from '../mocks/vscode';

import type { SettingsPage } from 'src/panels/ThemeMixerPanel';
import type { ExtensionContext } from 'vscode';
import type { MixerState } from '../mocks/mixerPage';
import type { TestWebviewPanel } from '../mocks/vscode';

const root = join(__dirname, '..', '..');
const english = (JSON.parse(readFileSync(join(root, 'src', 'i18n', 'locales', 'en.json'), 'utf8')) as { themeMixer: Record<string, string> }).themeMixer;

/** An extension with a file icon theme, a color theme and a product icon theme to mix */
const otherThemes = (folder: string) => {
  writeFileSync(join(folder, 'file.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16"/></svg>');
  writeFileSync(join(folder, 'icons.json'), JSON.stringify({ file: '_file', iconDefinitions: { _file: { iconPath: './file.svg' } } }));
  writeFileSync(join(folder, 'dark.json'), JSON.stringify({ colors: { 'editor.background': '#101010' }, tokenColors: [] }));
  writeFileSync(join(folder, 'font.woff'), '');
  writeFileSync(
    join(folder, 'product.json'),
    JSON.stringify({ fonts: [{ id: 'other', src: [{ format: 'woff', path: './font.woff' }] }], iconDefinitions: { gear: { fontCharacter: String.raw`\e001` } } }),
  );
  return {
    extensionPath: folder,
    id: 'other.themes',
    packageJSON: {
      contributes: {
        iconThemes: [{ id: 'other-icons', label: 'Other Icons', path: './icons.json' }],
        productIconThemes: [{ id: 'other-product', label: 'Other Product Icons', path: './product.json' }],
        themes: [{ label: 'Other Dark', path: './dark.json', uiTheme: 'vs-dark' }],
      },
      version: '1.0.0',
    },
  };
};

/**
 * The page (media/themeMixer.js) and the panel (src/panels/ThemeMixerPanel.ts) are written apart and only meet in a
 * running VS Code. Here the real page talks to the real panel: what the one sends is what the other reads.
 * The extension folder is this repository as built (`dist`): the panel only reads it.
 */
describe('the theme mixer: the page with its panel', () => {
  let folder: string;
  let page: MixerPage;
  let panel: TestWebviewPanel;
  let delivered: number;
  const globalState = new Map<string, unknown>();
  const context = {
    globalState: {
      get: (key: string) => globalState.get(key),
      update: async (key: string, value: unknown) => {
        if (value === undefined) globalState.delete(key);
        else globalState.set(key, value);
      },
    },
  } as unknown as ExtensionContext;

  /** Open the panel on a page and load it: the page asks for its state and gets it */
  const open = async (on: SettingsPage = 'icons') => {
    ThemeMixerPanel.show(context, on);
    panel = testState.webviewPanels.at(-1) as TestWebviewPanel;
    page = new MixerPage();
    delivered = 0;
    panel.onPost = (message) => page.receive(message);
    await deliver();
  };

  /** Hand the messages of the page to the panel, in their order */
  const deliver = async () => {
    while (delivered < page.messages.length) await panel.receive(page.messages[delivered++]);
  };

  /** The messages of the page handled, then the state sent again, as after the theme was regenerated */
  const applied = async () => {
    await deliver();
    await panel.receive({ type: 'ready' });
  };

  const state = () => (panel.posted.filter((message) => (message as { type: string }).type === 'state').at(-1) as { state: MixerState }).state;

  const nav = (label: string) => page.button(label, page.one('nav'));

  const layerNames = (section: string) =>
    page.all('table.packs tbody tr', page.section(section)).map((tr) => (tr.classList.contains('base') ? '*' : tr.querySelector('td span:nth-child(2)')?.textContent));

  before(async () => {
    await initI18next();
    folder = mkdtempSync(join(tmpdir(), 'afi-mixer-'));
    mkdirSync(folder, { recursive: true });
  });

  after(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  beforeEach(() => {
    testState.answers = [];
    testState.openDialogs = [];
    testState.config = {};
    testState.executed = [];
    testState.extensionPath = root;
    testState.sections = new Set();
    testState.extensions = [otherThemes(folder)];
    testState.webviewPanels = [];
    globalState.clear();
    forgetInstalledColorThemes();
    forgetInstalledProductThemes();
  });

  afterEach(() => {
    panel?.dispose();
    page?.close();
    testState.config = {};
    testState.executed = [];
    testState.extensionPath = '';
    testState.extensions = [];
    testState.webviewPanels = [];
    workspace.workspaceFolders = undefined;
    forgetInstalledColorThemes();
    forgetInstalledProductThemes();
  });

  describe('the panel', () => {
    it('lets the page run its script only, and load files only from this extension and the ones of the themes', async () => {
      await open();

      const html = panel.webview.html;
      const nonce = /script-src 'nonce-([^']+)';/.exec(html)?.[1];
      assert.ok(nonce && nonce.length >= 16, 'no nonce in the content security policy');
      assert.match(html, /default-src 'none';/);
      assert.ok(html.includes(`<script nonce="${nonce}" src="https://webview.test/${root.replaceAll('\\', '/')}/media/themeMixer.js"></script>`));
      assert.equal((html.match(/<script/g) ?? []).length, 1);
      assert.doesNotMatch(html, /unsafe-eval|script-src[^;]*unsafe-inline/);

      assert.equal(panel.options.enableScripts, true);
      assert.equal(panel.options.retainContextWhenHidden, false);
      assert.deepEqual((panel.options.localResourceRoots as Array<{ fsPath: string }>).map((uri) => uri.fsPath).sort(), [root, folder].sort());
    });

    it('opens on the page asked for, and moves the open window to another one', async () => {
      await open('colors');
      assert.equal(panel.title, english.title);
      assert.equal(page.one('h1').textContent, english.pageColors);

      ThemeMixerPanel.show(context, 'product');
      assert.equal(testState.webviewPanels.length, 1);
      assert.equal(panel.revealed, 1);
      assert.equal(page.one('h1').textContent, english.pageProduct);
    });

    it('gives a page loaded again its state, and its page only when another one was asked for meanwhile', async () => {
      await open('colors');
      nav(english.pageProduct).click();

      // hidden: VS Code drops the page, and loads it again when the panel is shown
      const saved = page.saved;
      page.close();
      page = new MixerPage(saved);
      delivered = 0;
      await deliver();
      assert.equal(page.one('h1').textContent, english.pageProduct);

      panel.visible = false;
      ThemeMixerPanel.show(context, 'icons');
      page.close();
      page = new MixerPage(saved);
      delivered = 0;
      await deliver();
      assert.equal(page.one('h1').textContent, english.pageIcons);
    });
  });

  describe('the state of the panel on the page', () => {
    it('has every string the page asks for, in English at least', async () => {
      await open();
      const script = readFileSync(join(root, 'media', 'themeMixer.js'), 'utf8');
      const asked = new Set([
        ...[...script.matchAll(/\bt\('(\w+)'\)/g)].map((match) => match[1]),
        // the keys the page builds: the modes, the kinds of Cool Islands a layer applies to, the kinds of the color themes
        ...['modeFill', 'modeOverride', 'dark', 'light'],
        ...[...script.matchAll(/: '(apply[A-Z]\w+)'/g)].map((match) => match[1]),
        // the warnings of the pages, the state of a part of the kit, the notices
        ...[...script.matchAll(/warning\(state\.\w+, '(\w+)'\)/g)].map((match) => match[1]),
        ...['inUse', 'notInUse'],
        ...[...script.matchAll(/'(notice[A-Z]\w+)'/g)].map((match) => match[1]),
        ...state().colors.accentTargetChoices.map((choice) => choice.label),
      ]);
      assert.ok(asked.size > 60, `only ${asked.size} strings found in the script`);

      const strings = state().strings;
      for (const key of asked) {
        assert.ok(english[key], `themeMixer.${key} is not in en.json`);
        assert.equal(strings[key], english[key], `the panel does not send ${key}`);
      }
    });

    it('draws every page: no key instead of a text, nothing undefined', async () => {
      await open('overview');

      const labels = [english.pageOverview, english.pageGeneral, english.pageAccent, english.pageColors, english.pageFiles, english.pageNames, english.pageIcons, english.pageProduct];
      assert.deepEqual(page.all('.nav-item').map((item) => item.textContent), labels);
      for (const label of labels) {
        page.click(nav(label));
        assert.equal(page.one('h1').textContent, label);
        const text = page.app.textContent ?? '';
        assert.doesNotMatch(text, /undefined|\[object |themeMixer\./, label);
        assert.ok(page.all('section').length > 0, label);
        for (const title of page.all('section h2')) assert.ok(Object.values(english).includes(title.textContent ?? ''), `${label}: ${title.textContent}`);
      }
    });

    it('shows on the overview the parts of the kit in use, the JetBrains fonts too', async () => {
      testState.sections = new Set(['editor', 'markdown.preview', 'workbench']);
      testState.config = { 'workbench.colorTheme': 'Cool Islands Dark' };
      await open('overview');
      const status = () => page.all('.card .status').map((item) => item.textContent);
      assert.deepEqual(status(), [english.notInUse, english.inUse, english.notInUse, english.notInUse]);

      testState.config['editor.fontFamily'] = EDITOR_FONT_FAMILY;
      testState.config['markdown.preview.fontFamily'] = UI_FONT_FAMILY;
      await applied();
      assert.deepEqual(status(), [english.notInUse, english.inUse, english.notInUse, english.inUse]);
    });

    it('shows the icons of this theme and of the other themes for the sample names', async () => {
      await open();
      const cells = page.all('td', page.all('table.preview tbody tr').find((tr) => page.one('code', tr).textContent === 'package.json') as HTMLElement);

      assert.match(page.one<HTMLImageElement>('td.result img.icon', cells[1].parentElement as HTMLElement).src, /\/dist\/.+\.svg$/);
      assert.deepEqual(page.all('table.preview thead th').map((cell) => cell.textContent), [english.name, english.result, 'material-icon-theme', 'Other Icons']);
      assert.equal(page.one<HTMLImageElement>('img.icon', cells[3]).src, `https://webview.test/${folder.replaceAll('\\', '/')}/file.svg`);
      // the default layer of the settings, not installed here
      assert.deepEqual(layerNames(english.layers), ['*', 'material-icon-theme']);
      assert.ok(page.one('table.packs .badge:not(.base)').textContent === english.notInstalled);
    });

    it('shows the accent presets, then the colors of Cool Islands and its code on the page of the color themes', async () => {
      await open('accent');
      assert.equal(page.all('.accent .swatch').length, ACCENT_PRESETS.length);

      page.click(nav(english.pageColors));
      assert.deepEqual(page.all('table.preview.colors thead th').map((cell) => cell.textContent), ['', english.result, english.base]);
      assert.match(page.one('table.preview.colors pre.code').textContent ?? '', /def total\(self, count: int\)/);
      assert.match(page.one('table.preview.colors .hex').textContent ?? '', /^#[\da-f]{6,8}$/);
      assert.deepEqual(page.all<HTMLOptionElement>('.add option', page.section(english.colorLayers)).map((option) => option.textContent), [`Other Dark (${english.dark})`]);
    });

    it('shows the glyphs of Cool Islands Icons with their font on the page of the product icons', async () => {
      await open('product');

      const glyph = page.one('table.preview td.result .icon.glyph.product');
      assert.ok(glyph.textContent);
      const family = glyph.style.fontFamily.replaceAll('"', '');
      assert.match(family, /^afi-/);
      assert.ok(page.document.head.querySelector('style')?.textContent?.includes(`font-family: "${family}"`), 'the font of the glyphs is not loaded');
      assert.deepEqual(page.all<HTMLOptionElement>('.add option', page.section(english.productLayers)).map((option) => option.value).includes('other-product'), true);
    });
  });

  describe('the page of the file icons', () => {
    type Preview = { id: number; preview: { rows: Array<{ current: string | null; draft: string | null; name: string }>; styles: Record<string, Array<{ name: string; src: string | null }>> }; type: string };
    const answers = () => panel.posted.filter((message) => (message as { type: string }).type === 'iconPreview') as Preview[];
    const row = (answer: Preview, name: string) => answer.preview.rows.find((item) => item.name === name);
    const card = (name: string) => page.all('.style-card').find((item) => item.querySelector('strong')?.textContent === name) as HTMLElement;
    const svg = (uri: string | null | undefined) => Buffer.from((uri ?? '').replace('data:image/svg+xml;base64,', ''), 'base64').toString('utf8');

    it('draws the icons of the settings and of the draft, as the theme would write them', async () => {
      await open('files');
      assert.equal(page.one('h1').textContent, english.pageFiles);
      const [first] = answers();
      assert.equal(first.id, 1);
      assert.ok(first.preview.rows.length > 10);
      for (const item of first.preview.rows) {
        assert.match(item.current ?? '', /^data:image\/svg\+xml;base64,/, item.name);
        assert.equal(item.draft, item.current, item.name);
      }
      assert.deepEqual(Object.keys(first.preview.styles).sort(), ['flat', 'glass', 'glossy', 'tile']);
      for (const icons of Object.values(first.preview.styles)) assert.ok(icons.every((icon) => icon.src), JSON.stringify(icons.map((icon) => icon.name)));
      // the glass style is the default: a quarter transparent; the flat style draws the icon as it is
      assert.match(svg(first.preview.styles.glass[0].src), /opacity="0\.75"/);
      assert.doesNotMatch(svg(first.preview.styles.flat[0].src), /opacity="0\.75"/);
      assert.equal(page.all('.look-table img').length, first.preview.rows.length * 2);

      page.click(card(english.styleFlat));
      page.setChecked(page.one<HTMLInputElement>('.check input', page.section(english.roleMarks)), false);
      page.tick(150);
      await deliver();
      const second = answers().at(-1) as Preview;
      assert.equal(second.id, 2);
      assert.equal(svg(row(second, 'main.py')?.current), svg(row(first, 'main.py')?.current));
      assert.notEqual(svg(row(second, 'main.py')?.draft), svg(row(second, 'main.py')?.current));
      assert.ok(page.all('.look-table tr.changed').length > 0);
      // nothing written yet
      assert.equal(configService.iconStyle, 'glass');
    });

    it('writes the settings the draft changes, and nothing for a value it does not take', async () => {
      await open('files');
      page.click(card(english.styleTile));
      page.choose(page.one<HTMLSelectElement>('select', page.section(english.folderTheme)), 'classic');
      page.click(page.button(english.apply));
      await applied();
      assert.equal(configService.iconStyle, 'tile');
      assert.equal(configService.folderTheme, 'classic');
      assert.equal(testState.config.roleMarks, undefined);
      assert.equal(page.button(english.apply).disabled, true);

      await panel.receive({ settings: { folderColor: 'red', iconStyle: 'neon', monochrome: 'yes', opacity: 5 }, type: 'iconLook' });
      await panel.receive({ settings: null, type: 'iconLook' });
      assert.deepEqual(Object.keys(testState.config).sort(), ['folderTheme', 'iconStyle']);
    });

    it('leaves the folders to the accent when the accent paints them', async () => {
      testState.config = { accentTargets: ['folders'] };
      await open('files');
      assert.equal(page.one<HTMLInputElement>('input[type="color"]', page.section(english.folderTheme)).disabled, true);

      await panel.receive({ draft: { folderColor: '#ff0000', iconStyle: 'flat' }, id: 7, type: 'iconPreview' });
      const answer = answers().at(-1) as Preview;
      assert.equal(answer.id, 7);
      assert.notEqual(row(answer, 'src/')?.draft, row(answer, 'src/')?.current);
      assert.doesNotMatch(svg(row(answer, 'src/')?.draft), /#ff0000/i);
    });
  });

  describe('the page of the names', () => {
    const rows = (title: string) => page.all('table.names tr', page.section(title));
    const choice = (name: string) => page.all('.choice').find((item) => item.textContent === name) as HTMLElement;
    const icons = () => panel.posted.filter((message) => (message as { type: string }).type === 'icons') as Array<{ icons: Record<string, string | null>; id: number }>;

    it('lists the names of the settings, and draws their icons and the icons to choose from', async () => {
      testState.config = { filesAssociations: { '*.tpl': 'HTML', 'notes.txt': 'markdwn' }, foldersAssociations: { old: 'C:/nowhere/box.svg' } };
      await open('names');
      assert.equal(page.one('h1').textContent, english.pageNames);
      assert.deepEqual(rows(english.kindFiles).map((row) => [page.one('code', row).textContent, page.one('.warning-text', row).textContent]), [
        ['*.tpl', ''],
        ['notes.txt', english.namesUnknown],
      ]);
      assert.equal(page.one('.warning-text', rows(english.kindFolders)[0]).textContent, english.namesMissing);
      assert.ok(state().associations.icons.files.length > 1000);
      assert.ok(state().associations.icons.folders.includes('src'));

      const [answer] = icons();
      assert.match(answer.icons['files:HTML'] ?? '', /^data:image\/svg\+xml;base64,/);
      assert.equal(answer.icons['files:markdwn'], null);
      assert.equal(answer.icons['folders:C:/nowhere/box.svg'], null);
      assert.equal(page.all('img', rows(english.kindFiles)[0]).length, 1);
      assert.ok(page.all('.choice img').length > 50);
    });

    it('writes a name given an icon, in the real case of its name, and replaces another spelling', async () => {
      testState.config = { filesAssociations: { 'Main.py': 'go', 'other.txt': 'markdown' } };
      await open('names');
      page.type(page.one<HTMLInputElement>('input.names-key'), 'main.py');
      page.type(page.one<HTMLInputElement>('input.names-search'), 'typescript');
      page.click(choice('typeScript'));
      page.click(page.button(english.add, page.one('.names-editor')));
      await applied();
      assert.deepEqual(testState.config.filesAssociations, { 'main.py': 'typeScript', 'other.txt': 'markdown' });
      assert.deepEqual(rows(english.kindFiles).map((row) => page.one('code', row).textContent), ['main.py', 'other.txt']);
    });

    it('renames, removes, and writes nothing for what is not an icon', async () => {
      testState.config = { foldersAssociations: { data: 'database' }, languagesAssociations: { python: 'python' } };
      await open('names');

      await panel.receive({ key: 'datasets', kind: 'folders', previous: 'data', type: 'association', value: 'SRC' });
      assert.deepEqual(testState.config.foldersAssociations, { datasets: 'src' });
      page.click(page.button(english.remove, rows(english.kindLanguages)[0]));
      await deliver();
      assert.equal(testState.config.languagesAssociations, undefined);

      for (const message of [
        { key: 'a', kind: 'folders', value: 'no-such-icon' },
        { key: 'a', kind: 'files', value: 'relative/logo.svg' },
        { key: ' ', kind: 'files', value: 'python' },
        { key: 'a', kind: 'colors', value: 'python' },
        { key: 'a\nb', kind: 'files', value: 'python' },
        { key: 'a', kind: 'files', value: 42 },
      ]) {
        await panel.receive({ ...message, type: 'association' });
      }
      assert.deepEqual(testState.config.foldersAssociations, { datasets: 'src' });
      assert.equal(testState.config.filesAssociations, undefined);

      await panel.receive({ key: 'logo.txt', kind: 'files', type: 'association', value: '~/icons/logo.svg' });
      assert.deepEqual(testState.config.filesAssociations, { 'logo.txt': '~/icons/logo.svg' });
    });

    it('asks for an svg file with the dialog of VS Code', async () => {
      await open('names');
      testState.openDialogs = ['C:/icons/logo.svg'];
      page.click(page.button(english.namesSvg, page.one('.names-editor')));
      await deliver();
      assert.equal(page.one('.chosen code').textContent, 'C:/icons/logo.svg');

      // cancelled: nothing changes
      page.click(page.button(english.namesSvg, page.one('.names-editor')));
      await deliver();
      assert.equal(page.one('.chosen code').textContent, 'C:/icons/logo.svg');
    });
  });

  describe('what the user changes on the page', () => {
    it('writes the layers of the icons, and the page shows them again', async () => {
      await open();

      page.click(page.button(english.addLayer));
      await applied();

      assert.deepEqual(normalizeLayers(configService.iconThemeLayers), [
        { files: 'override', folders: 'override', theme: 'other-icons' },
        { files: 'fill', folders: 'fill', theme: 'material-icon-theme' },
      ]);
      assert.deepEqual(layerNames(english.layers), ['Other Icons', '*', 'material-icon-theme']);
      assert.equal(page.pending, false);

      page.click(page.button(english.moveDown, page.one('table.packs tr.above')));
      page.click(page.button(english.remove, page.all('table.packs tr.below')[1]));
      await applied();
      assert.deepEqual(configService.iconThemeLayers, ['other-icons']);
      assert.deepEqual(layerNames(english.layers), ['*', 'Other Icons']);
    });

    it('writes a name given to a theme in the settings of the workspace, and takes it away', async () => {
      workspace.workspaceFolders = [{ name: 'project' }];
      await open();
      const add = () => page.one('.add', page.section(english.byName));

      page.type(page.one<HTMLInputElement>('input', add()), '*.vue');
      page.choose(page.one<HTMLSelectElement>('select', add()), 'other-icons');
      page.click(page.button(english.add, add()));
      await applied();
      assert.deepEqual(configService.iconThemeByName, { '*.vue': 'other-icons' });
      assert.equal(testState.lastTarget, 2);
      assert.equal(page.one('table.by-name code').textContent, '*.vue');

      page.click(page.button(english.remove, page.section(english.byName)));
      await applied();
      assert.equal(configService.iconThemeByName, undefined);
    });

    it('gives a sample name to the theme whose icon is clicked', async () => {
      await open();
      const cell = () => page.all('td', page.all('table.preview tbody tr').find((tr) => page.one('code', tr).textContent === 'README.md') as HTMLElement)[3];

      page.click(page.one('button.cell', cell()));
      await applied();

      assert.deepEqual(configService.iconThemeByName, { 'README.md': 'other-icons' });
      // no folder is open: there are no settings of a workspace to write (#73)
      assert.equal(testState.lastTarget, 1);
      assert.equal(page.one('button.cell', cell()).className, 'cell pinned');
    });

    it('writes the layers and the keys of the colors', async () => {
      await open('colors');

      page.click(page.button(english.addLayer));
      const add = page.one('.add', page.section(english.colorByKey));
      page.type(page.one<HTMLInputElement>('input', add), 'editor.background');
      page.click(page.button(english.add, add));
      await applied();

      assert.deepEqual(normalizeColorLayers(configService.colorThemeLayers).map(({ syntax, theme, ui }) => ({ syntax, theme, ui })), [
        { syntax: 'override', theme: 'Other Dark', ui: 'override' },
      ]);
      assert.deepEqual(configService.colorThemeByKey, { 'editor.background': 'Other Dark' });
      assert.deepEqual(layerNames(english.colorLayers), ['Other Dark', '*']);
      // the result takes the color of the other theme, and a column shows that theme
      assert.deepEqual(page.all('table.preview.colors thead th').map((cell) => cell.textContent), ['', english.result, english.base, 'Other Dark']);
      assert.equal(page.one('table.preview.colors td.result .hex').textContent, '#101010');
    });

    it('writes the accent color typed and the parts it also paints', async () => {
      await open('accent');

      page.type(page.one<HTMLInputElement>('input.accent-hex'), '#FF0000', true);
      page.setChecked(page.all<HTMLInputElement>('.accent-target input')[2], true);
      await applied();

      assert.equal(configService.accentColor, '#ff0000');
      assert.deepEqual(configService.accentTargets, ['folders']);
      assert.equal(page.one<HTMLInputElement>('input.accent-hex').value, '#ff0000');

      page.click(page.button(english.accentReset));
      await applied();
      assert.equal(configService.accentColor, undefined);
    });

    it('writes the layers and the icons of the product icons', async () => {
      await open('product');

      page.choose(page.one<HTMLSelectElement>('.add select', page.section(english.productLayers)), 'other-product');
      page.click(page.button(english.addLayer));
      const add = page.one('.add', page.section(english.productByName));
      page.type(page.one<HTMLInputElement>('input', add), 'gear');
      page.choose(page.one<HTMLSelectElement>('select', add), 'other-product');
      page.click(page.button(english.add, add));
      await applied();

      assert.deepEqual(normalizeProductLayers(configService.productIconThemeLayers), [{ mode: 'override', theme: 'other-product' }]);
      assert.deepEqual(configService.productIconByName, { gear: 'other-product' });
      assert.deepEqual(layerNames(english.productLayers), ['Other Product Icons', '*']);
    });

    it('keeps the sample names typed, without the empty lines, and goes back to the default ones', async () => {
      await open();
      const defaults = state().samples;

      page.type(page.one<HTMLTextAreaElement>('textarea'), ' main.py \n\nmain.py\ntests/');
      page.click(page.button(english.updateSamples));
      await deliver();
      assert.deepEqual(state().samples, ['main.py', 'tests/']);
      assert.deepEqual(page.all('table.preview tbody code').map((name) => name.textContent), ['main.py', 'tests/']);

      page.click(page.button(english.defaultSamples));
      await deliver();
      assert.deepEqual(state().samples, defaults);

      // no folder is open: the names stay
      page.click(page.button(english.workspaceSamples));
      await deliver();
      assert.deepEqual(state().samples, defaults);
    });

    it('runs the commands of its buttons', async () => {
      await open('overview');

      page.click(page.button(english.presets));
      page.click(page.button(english.useDark));
      page.click(page.button(english.useFonts));
      page.click(nav(english.pageGeneral));
      page.click(page.button(english.copyDiagnostics));
      await deliver();

      assert.deepEqual(testState.executed, [
        ['a-file-icon-vscode.choosePreset'],
        ['a-file-icon-vscode.useTheme', 'dark'],
        ['a-file-icon-vscode.useJetBrainsFonts'],
        ['a-file-icon-vscode.copyDiagnostics'],
      ]);
    });

    it('runs only its own commands, with the arguments they take', async () => {
      await open();
      for (const message of [
        { command: 'workbench.action.reloadWindow', type: 'run' },
        { argument: 'evil', command: 'useTheme', type: 'run' },
        { argument: ['dark'], command: 'useTheme', type: 'run' },
        { command: 'toString', type: 'run' },
        { command: 42, type: 'run' },
      ]) await panel.receive(message);

      assert.deepEqual(testState.executed, []);
    });

    it('restores the defaults only once the user says so', async () => {
      await open('general');

      page.click(page.button(english.restoreDefaults));
      await deliver();
      assert.deepEqual(testState.executed, []);
      assert.equal(testState.messages.at(-1)?.text, english.restoreDefaultsQuestion);

      testState.answers = [english.restoreDefaults];
      page.click(page.button(english.restoreDefaults));
      await deliver();
      assert.deepEqual(testState.executed, [['a-file-icon-vscode.restoreDefaultConfig']]);
    });

    it('writes the notices turned on and off, and nothing else', async () => {
      await open('general');
      const boxes = () => page.all<HTMLInputElement>('.check input');
      assert.deepEqual(boxes().map((box) => box.checked), [true, false, true, true]);

      page.setChecked(boxes()[1], true);
      page.setChecked(boxes()[0], false);
      await applied();
      assert.equal(configService.showUpdateMessage, true);
      assert.equal(configService.showWelcomeMessage, false);
      assert.deepEqual(boxes().map((box) => box.checked), [false, true, true, true]);

      await panel.receive({ key: 'opacity', on: false, type: 'notice' });
      await panel.receive({ key: 'showReloadMessage', on: 'no', type: 'notice' });
      assert.equal(configService.showReloadMessage, true);
      assert.equal(testState.config.opacity, undefined);
    });

    it('offers to undo the last theme combination', async () => {
      await open('general');
      assert.equal(page.button(english.undoPreset).disabled, true);

      await context.globalState.update('presetUndo', { preset: 'islands', previous: {} });
      await applied();
      assert.equal(page.button(english.undoPreset).disabled, false);
    });
  });
});
