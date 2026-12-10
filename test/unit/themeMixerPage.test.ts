import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { iconLayer, iconLookSettings, MixerPage, mixerState } from '../mocks/mixerPage';

import type { MixerState } from '../mocks/mixerPage';

/** The rows of the list of layers of a section, from the top: the layers and the base */
const rows = (page: MixerPage, section: string) =>
  page.all<HTMLTableRowElement>('table.packs tbody tr', page.section(section)).map((tr) => ({
    badges: page.all('.badge', tr).map((badge) => badge.textContent),
    base: tr.classList.contains('base'),
    boxes: page.all<HTMLInputElement>('td.part input', tr),
    name: (tr.querySelector('strong') ?? tr.querySelector('td span:nth-child(2)'))?.textContent ?? '',
    place: tr.className,
    tr,
  }));

/** The names of the rows from the top, the base as `*` */
const order = (page: MixerPage, section: string) => rows(page, section).map((row) => (row.base ? '*' : row.name));

const row = (page: MixerPage, section: string, name: string) => {
  const found = rows(page, section).find((item) => item.name === name);
  if (!found) throw new Error(`No row ${name}`);
  return found;
};

const SETI = 'vs-seti';
const MATERIAL = 'material-icon-theme';
const VSCODE_ICONS = 'vscode-icons';

/** A state with the three icon themes as layers, by their labels */
const withLayers = (...layers: Array<[theme: string, files: string, folders: string]>): MixerState => {
  const state = mixerState();
  const labels: Record<string, string> = { [MATERIAL]: 'Material', [SETI]: 'Seti', [VSCODE_ICONS]: 'VSCode Icons' };
  state.layers = layers.map(([theme, files, folders]) => iconLayer(theme, files, folders, labels[theme] ?? theme));
  return state;
};

/**
 * The page of the theme mixer had no test: its accent field refused every color with a digit from 0.2.0 to 1.10.0.
 * These run the script itself (media/themeMixer.js) in a DOM, as the user and the extension drive it.
 */
describe('the page of the theme mixer', () => {
  let page: MixerPage;

  // most of these are about the mixers: they start on the page of the file icons (a new window opens on the overview)
  beforeEach(() => {
    page = new MixerPage({ page: 'icons' });
  });

  afterEach(() => {
    page.close();
  });

  describe('the messages', () => {
    it('asks for its state once loaded, and draws nothing before it comes', () => {
      assert.deepEqual(page.messages, [{ type: 'ready' }]);
      assert.equal(page.app.childElementCount, 0);

      page.show(mixerState());
      assert.equal(page.one('h1').textContent, 'pageIcons');
      assert.deepEqual(page.all('section h2').map((title) => title.textContent), ['layers', 'byName', 'preview']);
    });

    it('takes the messages of its own origin only', () => {
      page.receive({ state: mixerState(), type: 'state' }, 'https://elsewhere.test');
      assert.equal(page.app.childElementCount, 0);

      page.receive({ page: 'colors', type: 'page' }, 'https://elsewhere.test');
      page.show(mixerState());
      assert.equal(page.one('.nav-item.selected').textContent, 'pageIcons');
    });

    it('ignores what is not a message of the extension', () => {
      for (const message of [undefined, null, 'state', 5, {}, { type: 'other' }, { page: 'nowhere', type: 'page' }, { tab: 'colors', type: 'tab' }]) page.receive(message);

      assert.equal(page.app.childElementCount, 0);
      assert.deepEqual(page.saved, { page: 'icons' });
    });

    it('uses the strings of the extension, and shows the key of one it was not given', () => {
      const state = mixerState();
      state.strings = { layers: '겹쳐 쓸 테마', pageIcons: '파일 아이콘 섞기' };
      page.show(state);

      assert.equal(page.one('h1').textContent, '파일 아이콘 섞기');
      assert.deepEqual(page.all('section h2').map((title) => title.textContent), ['겹쳐 쓸 테마', 'byName', 'preview']);
    });

    it('writes the names of the themes as text, never as markup', () => {
      const state = mixerState();
      const markup = '<img src=x onerror=alert(1)>';
      state.themes = [{ id: 'evil', label: markup }];
      state.layers = [iconLayer('evil', 'fill', 'fill', markup)];
      state.byName = [{ key: markup, theme: 'evil' }];
      state.columns = [{ id: 'evil', installed: true, label: markup }];
      state.rows = [{ icons: { evil: null }, name: markup, pinned: undefined, result: null }];
      page.show(state);

      assert.equal(page.all('img').length, 0);
      assert.equal(row(page, 'layers', markup).name, markup);
      assert.equal(page.one('code', page.section('byName')).textContent, markup);
    });

    it('has no way to write markup or to run a text in its script (docs/MAINTENANCE.md, the webview)', () => {
      const script = readFileSync(join(__dirname, '..', '..', 'media', 'themeMixer.js'), 'utf8');

      assert.doesNotMatch(script, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|srcdoc/);
    });

    it('does not check the spelling of the names and of the color typed', () => {
      page.show(mixerState());
      const spellcheck = (field: HTMLElement) => field.getAttribute('spellcheck') ?? String(field.spellcheck);
      assert.equal(spellcheck(page.one('textarea')), 'false');
      assert.equal(spellcheck(page.one('input.search')), 'false');

      page.click(page.button('pageAccent'));
      assert.equal(spellcheck(page.one('input.accent-hex')), 'false');
    });

    it('marks the page while a setting is being applied, until the next state', () => {
      page.show(withLayers([SETI, 'override', 'override']));
      assert.equal(page.pending, false);

      page.click(page.button('remove', row(page, 'layers', 'Seti').tr));
      assert.equal(page.pending, true);

      page.show(mixerState());
      assert.equal(page.pending, false);
    });

    it('stops waiting after half a minute when no state comes (nothing changed)', () => {
      page.show(withLayers([SETI, 'override', 'override']));
      page.click(page.button('remove', row(page, 'layers', 'Seti').tr));

      page.tick(29_000);
      assert.equal(page.pending, true);
      page.tick(1000);
      assert.equal(page.pending, false);
    });

    it('does not wait for the messages that write no setting', () => {
      page.show(mixerState());
      page.click(page.button('defaultSamples'));
      page.click(page.button('workspaceSamples'));
      page.click(page.button('pageOverview'));
      page.click(page.button('presets'));

      assert.deepEqual(page.messages.slice(1), [{ type: 'defaultSamples' }, { type: 'workspaceSamples' }, { command: 'choosePreset', type: 'run' }]);
      assert.equal(page.pending, false);
    });
  });

  describe('the page of the file icons', () => {
    const open = (change: (state: MixerState) => void = () => undefined) => {
      const state = mixerState();
      change(state);
      page.receive({ page: 'files', type: 'page' });
      page.show(state);
      return state;
    };
    const card = (name: string) => page.all('.style-card').find((item) => item.querySelector('strong')?.textContent === name) as HTMLElement;
    const bar = () => page.one('.look-bar');
    const icon = (src: string | null, name: string) => ({ name, src });
    const preview = (id: unknown, src = 'data:image/svg+xml;base64,AA==') => ({
      id,
      preview: {
        rows: [
          { current: src, draft: src, name: 'main.py' },
          { current: src, draft: null, name: 'notes/' },
        ],
        styles: { flat: [icon(src, 'main.py')], glass: [icon(src, 'main.py'), icon(null, 'src/')], glossy: [], tile: [] },
      },
      type: 'iconPreview',
    });

    it('shows the settings, and the icons the extension draws for them', () => {
      open();
      assert.deepEqual(page.all('.style-card strong').map((item) => item.textContent), ['styleGlass', 'styleGlossy', 'styleTile', 'styleFlat']);
      assert.equal(card('styleGlass').getAttribute('aria-checked'), 'true');
      assert.equal(page.one<HTMLInputElement>('.check input', page.section('roleMarks')).checked, true);
      assert.equal(page.one<HTMLSelectElement>('select', page.section('folderTheme')).value, 'specific');
      assert.equal(page.one<HTMLInputElement>('input[type="color"]', page.section('folderTheme')).value, '#90a4ae');
      assert.deepEqual(page.all('.range-value').map((item) => item.textContent), ['100%', '100%']);
      assert.equal(page.all('input[type="color"]', page.section('effects')).length, 0);
      assert.equal(bar().textContent?.startsWith('draftNone'), true);
      assert.equal(page.button('apply', bar()).disabled, true);

      // the icons are asked for at once, and the answer to that request is shown
      assert.deepEqual(page.sent('iconPreview'), [{ draft: {}, id: 1, type: 'iconPreview' }]);
      page.receive(preview(1));
      assert.deepEqual(page.all('.look-table tbody tr').map((row) => [row.className, row.querySelector('.name')?.textContent, page.all('img', row).length]), [
        ['', 'main.py', 2],
        ['changed', 'notes/', 1],
      ]);
      assert.equal(page.all('.look-icon.none', page.one('.look-table')).length, 1);
      assert.deepEqual(page.all('.look-icon', card('styleGlass')).map((item) => item.title), ['main.py', 'src/']);
      assert.equal(page.all('.look-icon', card('styleTile')).length, 0);

      // the same state asks for nothing more
      page.show(mixerState());
      page.tick(1000);
      assert.equal(page.sent('iconPreview').length, 1);
    });

    it('keeps the changes as a draft, asks for its icons once the changes stop, and shows only the last answer', () => {
      open();
      page.click(card('styleTile'));
      page.setChecked(page.one<HTMLInputElement>('.check input', page.section('roleMarks')), false);
      assert.equal(card('styleTile').getAttribute('aria-checked'), 'true');
      assert.equal(card('styleGlass').getAttribute('aria-checked'), 'false');
      assert.equal(page.sent('iconPreview').length, 1);
      assert.equal(page.pending, false);

      page.tick(150);
      assert.deepEqual(page.last('iconPreview'), { draft: { iconStyle: 'tile', roleMarks: false }, id: 2, type: 'iconPreview' });
      assert.equal(bar().classList.contains('changed'), true);
      assert.equal(page.button('apply', bar()).disabled, false);

      // an answer to an earlier request comes late: not shown
      page.receive(preview(1, 'data:old'));
      assert.equal(page.all('.look-table tbody tr').length, 0);
      page.receive(preview(2));
      assert.equal(page.all('.look-table tbody tr').length, 2);

      // back to the setting: the draft no longer has it
      page.setChecked(page.one<HTMLInputElement>('.check input', page.section('roleMarks')), true);
      page.tick(150);
      assert.deepEqual(page.last('iconPreview')?.draft, { iconStyle: 'tile' });
      assert.deepEqual(page.saved?.draft, { iconStyle: 'tile' });
    });

    it('applies the draft together, and drops what the settings now have', () => {
      open();
      page.click(card('styleFlat'));
      page.choose(page.one<HTMLSelectElement>('select', page.section('folderTheme')), 'classic');
      page.click(page.button('apply', bar()));
      assert.deepEqual(page.last('iconLook'), { settings: { folderTheme: 'classic', iconStyle: 'flat' }, type: 'iconLook' });
      assert.equal(page.pending, true);

      // one of them written so far: the other stays in the draft
      open((state) => {
        state.iconLook.settings.iconStyle = 'flat';
      });
      assert.deepEqual(page.saved?.draft, { folderTheme: 'classic' });
      assert.equal(card('styleFlat').getAttribute('aria-checked'), 'true');

      open((state) => {
        state.iconLook.settings.iconStyle = 'flat';
        state.iconLook.settings.folderTheme = 'classic';
      });
      assert.deepEqual(page.saved?.draft, {});
      assert.equal(page.button('apply', bar()).disabled, true);
    });

    it('discards the draft, or makes one of the defaults', () => {
      open((state) => {
        state.iconLook.settings.iconStyle = 'tile';
        state.iconLook.settings.opacity = 0.5;
      });
      page.click(page.button('defaultValue', bar()));
      assert.deepEqual(page.saved?.draft, { iconStyle: 'glass', opacity: 1 });
      assert.equal(card('styleGlass').getAttribute('aria-checked'), 'true');

      page.click(page.button('discard', bar()));
      assert.deepEqual(page.saved?.draft, {});
      assert.equal(card('styleTile').getAttribute('aria-checked'), 'true');
      assert.deepEqual(page.last('iconPreview')?.draft, {});
    });

    it('changes the effects with sliders that keep their drag, and the color of monochrome icons', () => {
      open();
      const slider = page.one<HTMLInputElement>('input[type="range"]', page.section('effects'));
      page.type(slider, '0.35');
      assert.equal(page.one<HTMLInputElement>('input[type="range"]', page.section('effects')), slider);
      assert.equal(page.all('.range-value')[0].textContent, '35%');
      assert.equal(bar().classList.contains('changed'), true);

      page.setChecked(page.all<HTMLInputElement>('.check input', page.section('effects'))[0], true);
      const color = page.one<HTMLInputElement>('input[type="color"]', page.section('effects'));
      color.value = '#FF0000';
      color.dispatchEvent(new page.window.Event('change', { bubbles: true }));
      page.tick(150);
      assert.deepEqual(page.last('iconPreview')?.draft, { monochrome: true, monochromeColor: '#ff0000', opacity: 0.35 });
    });

    it('leaves the folder color to the accent when the accent paints the folders', () => {
      open((state) => {
        state.iconLook.accentFolders = true;
        state.iconLook.settings.folderColor = '#abc';
      });
      const color = page.one<HTMLInputElement>('input[type="color"]', page.section('folderTheme'));
      assert.equal(color.disabled, true);
      assert.equal(color.value, '#aabbcc');
      page.click(page.button('open', page.section('folderTheme')));
      assert.equal(page.one('h1').textContent, 'pageAccent');
    });

    it('keeps the draft for a page loaded again', () => {
      page.close();
      page = new MixerPage({ draft: { iconStyle: 'glossy' }, page: 'files' });
      page.show(mixerState());
      assert.equal(card('styleGlossy').getAttribute('aria-checked'), 'true');
      assert.deepEqual(page.last('iconPreview'), { draft: { iconStyle: 'glossy' }, id: 1, type: 'iconPreview' });
      assert.deepEqual(iconLookSettings().iconStyle, 'glass');
    });
  });

  describe('the page of the names', () => {
    const open = (change: (state: MixerState) => void = () => undefined) => {
      const state = mixerState();
      change(state);
      page.receive({ page: 'names', type: 'page' });
      page.show(state);
      return state;
    };
    const editor = () => page.one('.names-editor');
    const keyField = () => page.one<HTMLInputElement>('input.names-key');
    const searchField = () => page.one<HTMLInputElement>('input.names-search');
    const choices = () => page.all('.choice > span:last-child').map((item) => item.textContent);
    const choice = (name: string) => page.all('.choice').find((item) => item.textContent === name) as HTMLElement;
    const rows = (title: string) => page.all('table.names tr', page.section(title));
    const kindSelect = () => page.one<HTMLSelectElement>('select', editor());
    const icon = 'data:image/svg+xml;base64,AA==';

    it('lists the names of each kind with what is wrong with them, and their icons drawn by the extension', () => {
      open((state) => {
        state.associations.files = [
          { key: '*.tpl', state: 'ok', value: 'markdown' },
          { key: 'notes.txt', state: 'unknown', value: 'markdwn' },
        ];
        state.associations.folders = [{ key: 'old', state: 'missing', value: 'C:/box.svg' }];
      });
      assert.deepEqual(rows('kindFiles').map((row) => [page.one('code', row).textContent, page.one('.value', row).textContent, page.one('.warning-text', row).textContent]), [
        ['*.tpl', 'markdown', ''],
        ['notes.txt', 'markdwn', 'namesUnknown'],
      ]);
      assert.equal(page.one('.warning-text', rows('kindFolders')[0]).textContent, 'namesMissing');
      assert.equal(page.one('.empty', page.section('kindLanguages')).textContent, 'namesNone');

      // one request for the icons of the rows and of the choices
      const [request] = page.sent('icons');
      assert.equal(page.sent('icons').length, 1);
      assert.deepEqual((request.icons as Array<{ kind: string; value: string }>).map((item) => `${item.kind}:${item.value}`), [
        'files:markdown', 'files:python', 'files:pythonTest', 'files:typeScript', 'files:markdwn', 'folders:C:/box.svg',
      ]);
      assert.equal(page.all('img.look-icon').length, 0);

      page.receive({ icons: { 'files:markdown': icon, 'files:markdwn': null, 'folders:C:/box.svg': null }, id: request.id, type: 'icons' });
      assert.equal(page.all('img.look-icon', page.section('kindFiles')).length, 1);
      assert.equal(page.all('img.look-icon', choice('markdown')).length, 1);
      // nothing asked twice
      assert.equal(page.sent('icons').length, 1);

      // a new state: the icons are asked again, the ones shown stay until they come, and an older answer is dropped
      open();
      assert.equal(page.sent('icons').length, 2);
      assert.equal(page.all('img.look-icon', choice('markdown')).length, 1);
      page.receive({ icons: { 'files:python': icon }, id: request.id, type: 'icons' });
      assert.equal(page.all('img.look-icon', choice('python')).length, 0);
    });

    it('gives a name an icon found by searching', () => {
      open();
      assert.equal(page.one('h2', editor()).textContent, 'namesAdd');
      assert.equal(page.button('add', editor()).disabled, true);

      page.type(keyField(), 'Makefile');
      page.type(searchField(), 'TEST');
      assert.deepEqual(choices(), ['pythonTest']);
      page.type(searchField(), 'py');
      assert.deepEqual(choices(), ['python', 'pythonTest']);
      page.type(searchField(), 'script');
      assert.deepEqual(choices(), ['typeScript']);
      page.type(searchField(), 'zzz');
      assert.equal(page.one('.empty', editor()).textContent, 'namesNoMatch');
      // the fields are the same ones: they keep their focus while the page is drawn again
      assert.equal(page.one('input.names-key'), keyField());

      page.type(searchField(), 'py');
      page.click(choice('python'));
      assert.equal(choice('python').getAttribute('aria-pressed'), 'true');
      assert.equal(page.one('code', page.one('.chosen')).textContent, 'python');
      page.click(page.button('add', editor()));
      assert.deepEqual(page.last('association'), { key: 'Makefile', kind: 'files', type: 'association', value: 'python' });
      assert.equal(page.pending, true);
      assert.deepEqual([keyField().value, searchField().value, page.button('add', editor()).disabled], ['', '', true]);
    });

    it('offers the folder icons for folders and the language ids for languages', () => {
      open();
      page.click(choice('python'));
      page.choose(kindSelect(), 'folders');
      assert.deepEqual(choices(), ['database', 'src', 'tests']);
      assert.equal(page.all('code', page.one('.chosen')).length, 0);
      assert.equal(keyField().placeholder, 'namesKeyFolders');
      assert.equal(keyField().getAttribute('list'), null);

      page.choose(kindSelect(), 'languages');
      assert.equal(keyField().getAttribute('list'), 'names-languages');
      assert.deepEqual(page.all<HTMLOptionElement>('#names-languages option').map((option) => option.value), ['python', 'typescript']);
    });

    it('changes a row: in its setting, or moved to another kind', () => {
      open((state) => {
        state.associations.files = [{ key: 'main.py', state: 'ok', value: 'python' }];
      });
      page.click(page.button('namesChange', rows('kindFiles')[0]));
      assert.equal(page.one('h2', editor()).textContent, 'namesEdit');
      assert.deepEqual([kindSelect().value, keyField().value], ['files', 'main.py']);
      page.type(keyField(), 'app.py');
      page.click(choice('pythonTest'));
      page.click(page.button('namesSave', editor()));
      assert.deepEqual(page.last('association'), { key: 'app.py', kind: 'files', previous: 'main.py', type: 'association', value: 'pythonTest' });
      assert.equal(page.one('h2', editor()).textContent, 'namesAdd');

      page.click(page.button('namesChange', rows('kindFiles')[0]));
      page.choose(kindSelect(), 'folders');
      page.click(choice('src'));
      page.click(page.button('namesSave', editor()));
      assert.deepEqual(page.sent('association').slice(-2), [
        { key: 'main.py', kind: 'files', type: 'association', value: null },
        { key: 'main.py', kind: 'folders', type: 'association', value: 'src' },
      ]);

      page.click(page.button('namesChange', rows('kindFiles')[0]));
      page.click(page.button('namesCancel', editor()));
      assert.deepEqual([page.one('h2', editor()).textContent, keyField().value], ['namesAdd', '']);
    });

    it('removes a row', () => {
      open((state) => {
        state.associations.languages = [{ key: 'python', state: 'ok', value: 'python' }];
      });
      page.click(page.button('remove', rows('kindLanguages')[0]));
      assert.deepEqual(page.last('association'), { key: 'python', kind: 'languages', type: 'association', value: null });
    });

    it('takes an svg file the user picks, for the last request only', () => {
      open();
      page.type(keyField(), 'logo.txt');
      page.click(page.button('namesSvg', editor()));
      page.click(page.button('namesSvg', editor()));
      assert.deepEqual(page.sent('chooseSvg'), [{ id: 1, type: 'chooseSvg' }, { id: 2, type: 'chooseSvg' }]);

      page.receive({ id: 1, path: 'C:/old.svg', type: 'chosenSvg' });
      assert.equal(page.all('code', page.one('.chosen')).length, 0);
      page.receive({ id: 2, path: 'C:/icons/logo.svg', type: 'chosenSvg' });
      assert.equal(page.one('.chosen code').textContent, 'C:/icons/logo.svg');
      page.click(page.button('add', editor()));
      assert.deepEqual(page.last('association'), { key: 'logo.txt', kind: 'files', type: 'association', value: 'C:/icons/logo.svg' });
    });
  });

  describe('the pages and their navigation', () => {
    const navigation = (target: MixerPage = page) => target.all('.nav-list > *').map((item) => item.textContent);
    const titles = () => page.all('section h2').map((title) => title.textContent);
    const crumbs = () => page.all('.crumbs span:not(.separator):not(.applying)').map((item) => item.textContent);
    const search = () => page.one<HTMLInputElement>('input.search');

    it('opens on the overview, and lists the pages under their group', () => {
      page.close();
      page = new MixerPage();
      page.show(mixerState());

      assert.equal(page.one('h1').textContent, 'pageOverview');
      assert.deepEqual(titles(), ['kit', 'presetsTitle']);
      assert.deepEqual(navigation(), ['pageOverview', 'pageGeneral', 'groupColors', 'pageAccent', 'pageColors', 'groupIcons', 'pageFiles', 'pageNames', 'pageIcons', 'pageProduct']);
      assert.deepEqual(crumbs(), ['Cool Theme Kit', 'pageOverview']);
      assert.equal(page.button('pageOverview', page.one('nav')).getAttribute('aria-current'), 'page');
    });

    it('shows the sections of the page clicked, and keeps the page for a page loaded again', () => {
      page.show(mixerState());
      const pages: Array<[string, string[], string]> = [
        ['pageAccent', ['accent'], 'accent'],
        ['pageColors', ['colorLayers', 'colorByKey', 'colorPreview'], 'colors'],
        ['pageProduct', ['productLayers', 'productByName', 'productPreview'], 'product'],
        ['pageGeneral', ['notices', 'presetsTitle', 'maintenance'], 'general'],
        ['pageIcons', ['layers', 'byName', 'preview'], 'icons'],
        ['pageFiles', ['iconStyle', 'roleMarks', 'folderTheme', 'effects'], 'files'],
        ['pageNames', ['namesAdd', 'kindFiles', 'kindFolders', 'kindLanguages'], 'names'],
      ];
      for (const [label, sections, id] of pages) {
        page.click(page.button(label, page.one('nav')));
        assert.equal(page.one('h1').textContent, label);
        assert.deepEqual(titles(), sections, label);
        assert.equal(page.one('.nav-item.selected').textContent, label);
        assert.equal(page.all('[aria-current="page"]').length, 1);
        assert.equal(page.saved?.page, id);
      }
    });

    it('shows where a page is, its group included', () => {
      page.show(mixerState());
      assert.deepEqual(crumbs(), ['Cool Theme Kit', 'groupIcons', 'pageIcons']);

      page.click(page.button('pageGeneral', page.one('nav')));
      assert.deepEqual(crumbs(), ['Cool Theme Kit', 'pageGeneral']);
    });

    it('opens on the page the extension asks for, before or after the state', () => {
      page.receive({ page: 'product', type: 'page' });
      assert.equal(page.app.childElementCount, 0);
      page.show(mixerState());
      assert.equal(page.one('h1').textContent, 'pageProduct');

      page.receive({ page: 'accent', type: 'page' });
      assert.equal(page.one('h1').textContent, 'pageAccent');
      assert.deepEqual({ page: page.saved?.page, scroll: page.saved?.scroll }, { page: 'accent', scroll: 0 });
    });

    it('comes back on its page and where it was scrolled to when it is loaded again', () => {
      page.close();
      page = new MixerPage({ page: 'colors', scroll: 240 });
      page.show(mixerState());

      assert.equal(page.one('h1').textContent, 'pageColors');
      assert.equal(page.scrolledTo, undefined);
      page.tick(16);
      assert.equal(page.scrolledTo, 240);
    });

    it('takes the tab a page of the earlier version kept, and the overview for a page it does not have', () => {
      page.close();
      page = new MixerPage({ tab: 'product' });
      page.show(mixerState());
      assert.equal(page.one('h1').textContent, 'pageProduct');

      page.close();
      page = new MixerPage({ page: 'nowhere' });
      page.show(mixerState());
      assert.equal(page.one('h1').textContent, 'pageOverview');
    });

    it('keeps the scroll position, and starts a page from its top', () => {
      page.show(mixerState());
      Object.defineProperty(page.window, 'scrollY', { configurable: true, value: 120.4 });
      page.window.dispatchEvent(new page.window.Event('scroll'));
      page.window.dispatchEvent(new page.window.Event('scroll'));
      page.tick(16);
      assert.equal(page.saved?.scroll, 120);

      page.click(page.button('pageProduct', page.one('nav')));
      assert.equal(page.saved?.scroll, 0);
      assert.equal(page.scrolledTo, 0);
    });

    it('offers a list of the pages for a narrow window', () => {
      page.show(mixerState());
      const select = page.one<HTMLSelectElement>('select.page-select');
      assert.deepEqual(
        page.all<HTMLOptionElement>('option', select).map((option) => option.textContent),
        ['pageOverview', 'pageGeneral', 'groupColors › pageAccent', 'groupColors › pageColors', 'groupIcons › pageFiles', 'groupIcons › pageNames', 'groupIcons › pageIcons', 'groupIcons › pageProduct'],
      );
      assert.equal(select.value, 'icons');

      page.choose(select, 'general');
      assert.equal(page.one('h1').textContent, 'pageGeneral');
      assert.equal(page.one<HTMLSelectElement>('select.page-select').value, 'general');
    });

    it('warns on each page whose theme is not the selected one', () => {
      const state = { ...mixerState(), active: false, colorActive: false, productActive: false };
      page.show(state);
      assert.equal(page.one('.warning').textContent, 'inactive');
      for (const [label, warning] of [['pageAccent', 'colorInactive'], ['pageColors', 'colorInactive'], ['pageProduct', 'productInactive'], ['pageFiles', 'inactive'], ['pageNames', 'inactive']]) {
        page.click(page.button(label, page.one('nav')));
        assert.equal(page.one('.warning').textContent, warning);
      }

      page.show(mixerState());
      assert.equal(page.all('.warning').length, 0);
    });

    it('offers to reload the window on the pages whose theme was rewritten', () => {
      const state = mixerState();
      state.reload = { colors: true, product: false };
      page.show(state);
      assert.equal(page.all('.reload').length, 0);

      page.click(page.button('pageProduct', page.one('nav')));
      assert.equal(page.all('.reload').length, 0);

      page.click(page.button('pageAccent', page.one('nav')));
      assert.equal(page.all('.reload').length, 1);
      page.click(page.button('pageColors', page.one('nav')));
      page.click(page.button('reloadWindow', page.one('.reload')));
      assert.deepEqual(page.messages.at(-1), { type: 'reload' });
    });

    describe('searched', () => {
      it('finds the pages by their title, group, keywords and the titles of their sections, in any case', () => {
        page.show(mixerState());

        page.type(search(), 'BYNAME');
        assert.deepEqual(navigation(), ['groupIcons', 'pageIcons', 'pageProduct']);

        page.type(search(), 'groupcolors preview');
        assert.deepEqual(navigation(), ['groupColors', 'pageColors']);

        page.type(search(), 'keywordsgeneral');
        assert.deepEqual(navigation(), ['pageGeneral']);

        page.type(search(), '');
        assert.equal(navigation().length, 10);
      });

      it('finds a Korean word typed in any composition', () => {
        const state = mixerState();
        state.strings = { keywordsAccent: '포커스 버튼', pageAccent: '강조색' };
        page.show(state);

        page.type(search(), '강조'.normalize('NFD'));
        assert.deepEqual(navigation(), ['groupColors', '강조색']);
        page.type(search(), '버튼');
        assert.deepEqual(navigation(), ['groupColors', '강조색']);
      });

      it('says so when no page matches', () => {
        page.show(mixerState());
        page.type(search(), 'nothing here');

        assert.deepEqual(navigation(), ['noResults']);
        // the page shown stays
        assert.equal(page.one('h1').textContent, 'pageIcons');
      });

      it('goes to the first page found with Enter, and clears the search with Escape', () => {
        page.show(mixerState());
        page.type(search(), 'preview');
        page.key(search(), 'Enter');
        assert.equal(page.one('h1').textContent, 'pageColors');

        page.key(search(), 'Escape');
        assert.equal(search().value, '');
        assert.equal(navigation().length, 10);
      });

      it('keeps the field, its text and its focus when the page is drawn again', () => {
        page.show(mixerState());
        const field = search();
        field.focus();
        page.type(field, 'accent');

        page.show(mixerState());
        assert.equal(search(), field);
        assert.equal(page.document.activeElement, field);
        assert.equal(field.value, 'accent');
        assert.deepEqual(navigation(), ['groupColors', 'pageAccent']);
      });
    });
  });

  describe('the overview', () => {
    const cards = () =>
      page.all('.card').map((card) => ({
        actions: page.all('button', card).map((item) => item.textContent),
        status: page.one('.status', card).textContent,
        title: page.one('h3', card).textContent,
      }));
    const card = (title: string) => page.all('.card').find((item) => page.one('h3', item).textContent === title) as HTMLElement;
    const overview = (change: (state: MixerState) => void = () => undefined) => {
      const state = mixerState();
      change(state);
      page.receive({ page: 'overview', type: 'page' });
      page.show(state);
    };

    it('shows each part of the kit in use, and the page to customize it', () => {
      overview();
      assert.deepEqual(cards(), [
        { actions: ['open'], status: 'inUse', title: 'cardIcons' },
        { actions: ['open'], status: 'inUse', title: 'cardColors' },
        { actions: ['open'], status: 'inUse', title: 'cardProduct' },
        { actions: ['useFonts'], status: 'notInUse', title: 'cardFonts' },
      ]);

      page.click(page.button('open', card('cardColors')));
      assert.equal(page.one('h1').textContent, 'pageAccent');
    });

    it('uses a part of the kit not in use with its button, and stops using the fonts', () => {
      overview((state) => {
        Object.assign(state, { active: false, colorActive: false, fontsActive: true, productActive: false });
      });
      assert.deepEqual(cards().map((item) => [item.status, item.actions]), [
        ['notInUse', ['useTheme', 'open']],
        ['notInUse', ['useDark', 'useLight', 'open']],
        ['notInUse', ['useTheme', 'open']],
        ['inUse', ['removeFonts']],
      ]);

      page.click(page.button('useTheme', card('cardIcons')));
      page.click(page.button('useLight', card('cardColors')));
      page.click(page.button('useTheme', card('cardProduct')));
      page.click(page.button('removeFonts', card('cardFonts')));
      assert.deepEqual(page.messages.slice(1), [
        { argument: 'icons', command: 'useTheme', type: 'run' },
        { argument: 'light', command: 'useTheme', type: 'run' },
        { argument: 'product', command: 'useTheme', type: 'run' },
        { command: 'removeJetBrainsFonts', type: 'run' },
      ]);
      // the commands write no setting of the kit: no theme to wait for
      assert.equal(page.pending, false);
    });

    it('offers the theme combinations', () => {
      overview();
      page.click(page.button('presets'));
      assert.deepEqual(page.messages.at(-1), { command: 'choosePreset', type: 'run' });
    });
  });

  describe('the general page', () => {
    const general = (change: (state: MixerState) => void = () => undefined) => {
      const state = mixerState();
      change(state);
      page.receive({ page: 'general', type: 'page' });
      page.show(state);
    };
    const boxes = () => page.all<HTMLInputElement>('.check input', page.section('notices'));

    it('turns the notices on and off', () => {
      general();
      assert.deepEqual(page.all('.check', page.section('notices')).map((item) => item.textContent), ['noticeWelcome', 'noticeUpdate', 'noticeReload', 'noticeFont']);
      assert.deepEqual(boxes().map((box) => box.checked), [true, false, true, true]);

      page.setChecked(boxes()[1], true);
      page.setChecked(boxes()[3], false);
      assert.deepEqual(page.sent('notice'), [
        { key: 'showUpdateMessage', on: true, type: 'notice' },
        { key: 'showFontMessage', on: false, type: 'notice' },
      ]);
      assert.equal(page.pending, true);
    });

    it('undoes the last theme combination only when there is one', () => {
      general();
      assert.equal(page.button('undoPreset').disabled, true);

      general((state) => {
        state.undo = true;
      });
      page.click(page.button('undoPreset'));
      page.click(page.button('presets'));
      assert.deepEqual(page.sent('run'), [
        { command: 'undoPreset', type: 'run' },
        { command: 'choosePreset', type: 'run' },
      ]);
    });

    it('copies the diagnostics and restores the defaults', () => {
      general();
      page.click(page.button('copyDiagnostics'));
      page.click(page.button('restoreDefaults'));

      assert.deepEqual(page.sent('run'), [
        { command: 'copyDiagnostics', type: 'run' },
        { command: 'restoreDefaultConfig', type: 'run' },
      ]);
    });
  });

  describe('the layers of the icons, like resource packs', () => {
    it('lists the layers that override over the base, the ones that only fill under it', () => {
      page.show(withLayers([MATERIAL, 'fill', 'fill'], [SETI, 'override', 'override'], [VSCODE_ICONS, 'off', 'override']));

      assert.deepEqual(order(page, 'layers'), ['Seti', 'VSCode Icons', '*', 'Material']);
      assert.deepEqual(rows(page, 'layers').map((item) => item.place), ['above', 'above', 'base', 'below']);
      assert.deepEqual(rows(page, 'layers').map((item) => item.boxes.map((box) => box.checked)), [[true, true], [false, true], [], [true, true]]);
    });

    it('gives the base no box, no button and no handle to drag', () => {
      page.show(withLayers([SETI, 'override', 'override']));
      const base = row(page, 'layers', 'Cool Icons');

      assert.equal(base.base, true);
      assert.equal(page.all('button', base.tr).length, 0);
      assert.equal(base.tr.getAttribute('draggable'), null);
      assert.deepEqual(base.badges, ['baseBadge']);
    });

    it('adds a layer on top with every part on, and offers the themes not yet used', () => {
      page.show(withLayers([SETI, 'fill', 'fill']));
      const add = page.one('.add', page.section('layers'));
      assert.deepEqual(page.all<HTMLOptionElement>('option', add).map((option) => option.value), [MATERIAL, VSCODE_ICONS]);

      page.choose(page.one<HTMLSelectElement>('select', add), VSCODE_ICONS);
      page.click(page.button('addLayer'));

      assert.deepEqual(order(page, 'layers'), ['VSCode Icons', '*', 'Seti']);
      assert.deepEqual(page.last('layers'), {
        layers: [
          { files: 'override', folders: 'override', theme: VSCODE_ICONS },
          { files: 'fill', folders: 'fill', theme: SETI },
        ],
        type: 'layers',
      });
      assert.deepEqual(page.all<HTMLOptionElement>('.add option', page.section('layers')).map((option) => option.value), [MATERIAL]);
    });

    it('offers nothing to add once every theme is a layer, and says so when no theme is installed', () => {
      page.show(withLayers([SETI, 'fill', 'fill'], [MATERIAL, 'fill', 'fill'], [VSCODE_ICONS, 'fill', 'fill']));
      assert.equal(page.all('.add', page.section('layers')).length, 0);
      assert.equal(page.all('.empty', page.section('layers')).length, 0);

      const state = mixerState();
      state.themes = [];
      page.show(state);
      assert.equal(page.one('.empty', page.section('layers')).textContent, 'noThemes');
    });

    it('turns the parts that are on to fill when a layer goes under the base, to override when it goes over it', () => {
      page.show(withLayers([SETI, 'override', 'off']));

      page.click(page.button('moveDown', row(page, 'layers', 'Seti').tr));
      assert.deepEqual(order(page, 'layers'), ['*', 'Seti']);
      assert.deepEqual(page.last('layers')?.layers, [{ files: 'fill', folders: 'off', theme: SETI }]);

      page.click(page.button('moveUp', row(page, 'layers', 'Seti').tr));
      assert.deepEqual(order(page, 'layers'), ['Seti', '*']);
      assert.deepEqual(page.last('layers')?.layers, [{ files: 'override', folders: 'off', theme: SETI }]);
    });

    it('changes the order of the layers of one side: the higher one comes first in the setting', () => {
      page.show(withLayers([SETI, 'fill', 'fill'], [MATERIAL, 'fill', 'fill']));

      page.click(page.button('moveUp', row(page, 'layers', 'Material').tr));

      assert.deepEqual(order(page, 'layers'), ['*', 'Material', 'Seti']);
      assert.deepEqual(page.last('layers')?.layers, [
        { files: 'fill', folders: 'fill', theme: MATERIAL },
        { files: 'fill', folders: 'fill', theme: SETI },
      ]);
    });

    it('cannot move the first row up nor the last one down', () => {
      page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'fill', 'fill']));

      assert.equal(page.button('moveUp', row(page, 'layers', 'Seti').tr).disabled, true);
      assert.equal(page.button('moveDown', row(page, 'layers', 'Seti').tr).disabled, false);
      assert.equal(page.button('moveUp', row(page, 'layers', 'Material').tr).disabled, false);
      assert.equal(page.button('moveDown', row(page, 'layers', 'Material').tr).disabled, true);
    });

    it('keeps the modes of a setting written by hand until its row crosses the base, and shows them', () => {
      page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'override', 'fill']));
      assert.deepEqual(row(page, 'layers', 'Material').badges, ['modeFill']);
      assert.deepEqual(row(page, 'layers', 'Seti').badges, []);

      page.click(page.button('moveUp', row(page, 'layers', 'Material').tr));
      assert.deepEqual(page.last('layers')?.layers, [
        { files: 'override', folders: 'fill', theme: MATERIAL },
        { files: 'override', folders: 'override', theme: SETI },
      ]);

      page.click(page.button('moveDown', row(page, 'layers', 'Material').tr));
      page.click(page.button('moveDown', row(page, 'layers', 'Material').tr));
      assert.deepEqual(order(page, 'layers'), ['Seti', '*', 'Material']);
      assert.deepEqual(page.last('layers')?.layers, [
        { files: 'override', folders: 'override', theme: SETI },
        { files: 'fill', folders: 'fill', theme: MATERIAL },
      ]);
      assert.deepEqual(row(page, 'layers', 'Material').badges, []);
    });

    it('turns a part off and on with the mode of the side of its row', () => {
      page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'fill', 'fill']));

      page.setChecked(row(page, 'layers', 'Seti').boxes[0], false);
      assert.deepEqual(page.last('layers')?.layers, [
        { files: 'off', folders: 'override', theme: SETI },
        { files: 'fill', folders: 'fill', theme: MATERIAL },
      ]);
      page.setChecked(row(page, 'layers', 'Seti').boxes[0], true);
      page.setChecked(row(page, 'layers', 'Material').boxes[1], false);
      page.setChecked(row(page, 'layers', 'Material').boxes[1], true);
      assert.deepEqual(page.last('layers')?.layers, [
        { files: 'override', folders: 'override', theme: SETI },
        { files: 'fill', folders: 'fill', theme: MATERIAL },
      ]);
    });

    it('leaves a layer turned off where it was: the settings only keep `off`', () => {
      page.show(withLayers([SETI, 'override', 'override']));
      page.setChecked(row(page, 'layers', 'Seti').boxes[0], false);
      page.setChecked(row(page, 'layers', 'Seti').boxes[1], false);
      assert.deepEqual(page.last('layers')?.layers, [{ files: 'off', folders: 'off', theme: SETI }]);
      assert.equal(page.saved?.places?.[`icons:${SETI}`], 'above');

      // the answer of the extension, then the same page loaded again
      page.show(withLayers([SETI, 'off', 'off']));
      assert.deepEqual(order(page, 'layers'), ['Seti', '*']);
      const saved = page.saved;
      page.close();
      page = new MixerPage(saved);
      page.show(withLayers([SETI, 'off', 'off']));
      assert.deepEqual(order(page, 'layers'), ['Seti', '*']);

      page.setChecked(row(page, 'layers', 'Seti').boxes[1], true);
      assert.deepEqual(page.last('layers')?.layers, [{ files: 'off', folders: 'override', theme: SETI }]);
    });

    it('puts a layer turned off in the settings under the base', () => {
      page.show(withLayers([SETI, 'off', 'off']));
      assert.deepEqual(order(page, 'layers'), ['*', 'Seti']);

      page.setChecked(row(page, 'layers', 'Seti').boxes[0], true);
      assert.deepEqual(page.last('layers')?.layers, [{ files: 'fill', folders: 'off', theme: SETI }]);
    });

    it('moves a layer turned off across the base without turning it on', () => {
      page.show(withLayers([SETI, 'off', 'off']));

      page.click(page.button('moveUp', row(page, 'layers', 'Seti').tr));

      assert.deepEqual(order(page, 'layers'), ['Seti', '*']);
      assert.deepEqual(page.last('layers')?.layers, [{ files: 'off', folders: 'off', theme: SETI }]);
      assert.equal(page.saved?.places?.[`icons:${SETI}`], 'above');
    });

    it('removes a layer', () => {
      page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'fill', 'fill']));

      page.click(page.button('remove', row(page, 'layers', 'Seti').tr));

      assert.deepEqual(order(page, 'layers'), ['*', 'Material']);
      assert.deepEqual(page.last('layers')?.layers, [{ files: 'fill', folders: 'fill', theme: MATERIAL }]);
    });

    it('marks a layer whose theme is not installed', () => {
      const state = withLayers([SETI, 'fill', 'fill']);
      state.layers[0].installed = false;
      page.show(state);

      assert.deepEqual(row(page, 'layers', 'Seti').badges, ['notInstalled']);
    });

    describe('dragged', () => {
      it('drops a row before the row whose upper half it is dropped on', () => {
        page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'fill', 'fill']));

        const marked = page.drag(row(page, 'layers', 'Material').tr, row(page, 'layers', 'Seti').tr, 'upper');

        assert.equal(marked, true);
        assert.deepEqual(page.dragData, { 'text/plain': MATERIAL });
        assert.deepEqual(order(page, 'layers'), ['Material', 'Seti', '*']);
        assert.deepEqual(page.last('layers')?.layers, [
          { files: 'override', folders: 'override', theme: MATERIAL },
          { files: 'override', folders: 'override', theme: SETI },
        ]);
        assert.equal(page.all('.drop-before, .drop-after').length, 0);
      });

      it('drops a row after the row whose lower half it is dropped on', () => {
        page.show(withLayers([SETI, 'override', 'override'], [VSCODE_ICONS, 'override', 'override'], [MATERIAL, 'fill', 'fill']));

        const marked = page.drag(row(page, 'layers', 'Seti').tr, row(page, 'layers', 'Material').tr, 'lower');

        assert.equal(marked, true);
        assert.deepEqual(order(page, 'layers'), ['VSCode Icons', '*', 'Material', 'Seti']);
        assert.deepEqual(page.last('layers')?.layers, [
          { files: 'override', folders: 'override', theme: VSCODE_ICONS },
          { files: 'fill', folders: 'fill', theme: MATERIAL },
          { files: 'fill', folders: 'fill', theme: SETI },
        ]);
      });

      it('takes the base as a place to drop: over it or under it', () => {
        page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'fill', 'fill']));

        page.drag(row(page, 'layers', 'Seti').tr, row(page, 'layers', 'Cool Icons').tr, 'lower');
        assert.deepEqual(order(page, 'layers'), ['*', 'Seti', 'Material']);

        page.drag(row(page, 'layers', 'Material').tr, row(page, 'layers', 'Cool Icons').tr, 'upper');
        assert.deepEqual(order(page, 'layers'), ['Material', '*', 'Seti']);
      });

      it('changes nothing when a row is dropped where it is', () => {
        page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'fill', 'fill']));

        page.drag(row(page, 'layers', 'Seti').tr, row(page, 'layers', 'Seti').tr, 'upper');
        page.drag(row(page, 'layers', 'Seti').tr, row(page, 'layers', 'Seti').tr, 'lower');
        page.drag(row(page, 'layers', 'Seti').tr, row(page, 'layers', 'Cool Icons').tr, 'upper');

        assert.equal(page.sent('layers').length, 0);
      });

      it('takes nothing dropped that is not one of its rows', () => {
        page.show(withLayers([SETI, 'override', 'override']));
        const target = row(page, 'layers', 'Seti').tr;
        const over = new page.window.MouseEvent('dragover', { bubbles: true, cancelable: true });

        target.dispatchEvent(over);
        target.dispatchEvent(new page.window.MouseEvent('drop', { bubbles: true, cancelable: true }));

        assert.equal(over.defaultPrevented, false);
        assert.equal(target.classList.length, 1);
        assert.equal(page.sent('layers').length, 0);
      });

      it('unmarks a row the dragged one leaves', () => {
        page.show(withLayers([SETI, 'override', 'override'], [MATERIAL, 'fill', 'fill']));
        const target = row(page, 'layers', 'Material').tr;

        row(page, 'layers', 'Seti').tr.dispatchEvent(new page.window.MouseEvent('dragstart', { bubbles: true }));
        target.dispatchEvent(new page.window.MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 5 }));
        assert.equal(target.classList.contains('drop-after'), true);
        target.dispatchEvent(new page.window.MouseEvent('dragleave', { bubbles: true }));

        assert.equal(target.className, 'below');
      });
    });
  });

  describe('the names given to one theme', () => {
    const names = (target: MixerPage) =>
      target.all('table.by-name tr', target.section('byName')).map((tr) => [target.one('code', tr).textContent, target.one<HTMLSelectElement>('select', tr).value]);

    it('adds a name with the button or Enter, trimmed, and not an empty one', () => {
      page.show(mixerState());
      assert.equal(page.one('.empty', page.section('byName')).textContent, 'noByName');
      const add = () => page.one('.add', page.section('byName'));

      page.type(page.one<HTMLInputElement>('input', add()), '  *.vue ');
      page.choose(page.one<HTMLSelectElement>('select', add()), SETI);
      page.click(page.button('add', add()));
      assert.deepEqual(page.last('byName')?.byName, [{ key: '*.vue', theme: SETI }]);

      page.type(page.one<HTMLInputElement>('input', add()), 'src/');
      page.key(page.one<HTMLInputElement>('input', add()), 'a');
      assert.equal(page.sent('byName').length, 1);
      page.key(page.one<HTMLInputElement>('input', add()), 'Enter');
      assert.deepEqual(page.last('byName')?.byName, [{ key: '*.vue', theme: SETI }, { key: 'src/', theme: MATERIAL }]);

      page.type(page.one<HTMLInputElement>('input', add()), '   ');
      page.click(page.button('add', add()));
      assert.equal(page.sent('byName').length, 2);
      assert.deepEqual(names(page), [['*.vue', SETI], ['src/', MATERIAL]]);
    });

    it('offers this theme first, to give a name its own icon back', () => {
      page.show(mixerState());

      const options = page.all<HTMLOptionElement>('.add option', page.section('byName'));
      assert.deepEqual(options.map((option) => [option.value, option.textContent]), [
        ['cool-theme-kit-icons', 'Cool Icons'],
        [MATERIAL, 'Material Icon Theme'],
        [SETI, 'Seti'],
        [VSCODE_ICONS, 'VSCode Icons'],
      ]);
      assert.equal(page.one<HTMLSelectElement>('.add select', page.section('byName')).value, MATERIAL);
    });

    it('replaces a name written in another case, as VS Code compares the names', () => {
      const state = mixerState();
      state.byName = [{ key: 'README.md', theme: SETI }, { key: '*.vue', theme: SETI }];
      page.show(state);
      const add = page.one('.add', page.section('byName'));

      page.type(page.one<HTMLInputElement>('input', add), 'readme.MD');
      page.click(page.button('add', add));

      assert.deepEqual(page.last('byName')?.byName, [{ key: '*.vue', theme: SETI }, { key: 'readme.MD', theme: MATERIAL }]);
    });

    it('changes the theme of a name, and removes a name', () => {
      const state = mixerState();
      state.byName = [{ key: '*.vue', theme: SETI }, { key: 'src/', theme: MATERIAL }];
      page.show(state);

      page.choose(page.one<HTMLSelectElement>('table.by-name select', page.section('byName')), 'cool-theme-kit-icons');
      assert.deepEqual(page.last('byName')?.byName, [{ key: '*.vue', theme: 'cool-theme-kit-icons' }, { key: 'src/', theme: MATERIAL }]);

      page.click(page.button('remove', page.section('byName')));
      assert.deepEqual(page.last('byName')?.byName, [{ key: 'src/', theme: MATERIAL }]);
      assert.deepEqual(names(page), [['src/', MATERIAL]]);
    });

    it('keeps showing a theme that is no longer installed for the name that has it', () => {
      const state = mixerState();
      state.byName = [{ key: '*.vue', theme: 'gone-theme' }];
      page.show(state);

      assert.deepEqual(names(page), [['*.vue', 'gone-theme']]);
    });
  });

  describe('the preview of the icons', () => {
    const image = (source: string) => ({ kind: 'image', src: source });
    const preview = () => {
      const state = mixerState();
      state.columns = [
        { id: MATERIAL, installed: true, label: 'Material' },
        { id: SETI, installed: true, label: 'Seti' },
      ];
      state.rows = [
        {
          icons: { [MATERIAL]: image('material/ts.svg'), [SETI]: { character: '', color: '#519aba', font: 'seti', kind: 'glyph', size: '150%' } },
          name: 'a.ts',
          pinned: undefined,
          result: image('own/ts.svg'),
        },
        { icons: { [MATERIAL]: { currentColor: true, kind: 'image', src: 'modern/folder.svg' }, [SETI]: null }, name: 'src/', pinned: SETI, result: null },
      ];
      state.fonts = [{ family: 'afi-seti', src: 'url("seti.woff") format("woff")', style: 'normal', weight: 'normal' }];
      return state;
    };
    const cells = (name: string) => {
      const tr = page.all('table.preview tbody tr').find((item) => page.one('code', item).textContent === name);
      if (!tr) throw new Error(`No row ${name}`);
      return page.all('td', tr);
    };

    it('draws an image, a glyph with its font, an icon in the color of the text, and a dash for none', () => {
      page.show(preview());
      const [, result, material, seti] = cells('a.ts');

      assert.equal(page.one<HTMLImageElement>('img.icon', result).getAttribute('src'), 'own/ts.svg');
      assert.equal(page.one<HTMLImageElement>('img.icon', material).getAttribute('src'), 'material/ts.svg');
      const glyph = page.one('.icon.glyph', seti);
      assert.equal(glyph.textContent, '');
      assert.match(glyph.style.fontFamily, /^"?afi-seti"?$/);
      assert.equal(glyph.style.fontSize, '150%');
      assert.equal(glyph.style.color, 'rgb(81, 154, 186)');

      const [, folderResult, mask, none] = cells('src/');
      assert.equal(page.one('.icon.none', folderResult).textContent, '–');
      assert.match((page.one('.icon.mask', mask).style as unknown as { maskImage: string }).maskImage, /modern\/folder\.svg/);
      assert.equal(page.all('button', none).length, 0);
      assert.equal(page.one('.icon.none', none).textContent, '–');
    });

    it('loads the fonts of the glyphs', () => {
      page.show(preview());

      assert.equal(
        page.document.head.querySelector('style')?.textContent,
        '@font-face { font-family: "afi-seti"; src: url("seti.woff") format("woff"); font-style: normal; font-weight: normal; }',
      );
    });

    it('gives a name to the theme whose icon is clicked, to another one, and back to none', () => {
      page.show(preview());

      page.click(page.one('button.cell', cells('a.ts')[2]));
      assert.deepEqual(page.last('byName')?.byName, [{ key: 'a.ts', theme: MATERIAL }]);

      page.click(page.one('button.cell', cells('a.ts')[3]));
      assert.deepEqual(page.last('byName')?.byName, [{ key: 'a.ts', theme: SETI }]);

      page.click(page.one('button.cell', cells('a.ts')[3]));
      assert.deepEqual(page.last('byName')?.byName, []);
    });

    it('marks the icon of the theme a name was given to', () => {
      const state = preview();
      state.rows[0].pinned = MATERIAL;
      page.show(state);

      assert.equal(page.one('button.cell', cells('a.ts')[2]).className, 'cell pinned');
      assert.equal(page.one<HTMLButtonElement>('button.cell', cells('a.ts')[2]).title, 'unpin: a.ts → Material');
      assert.equal(page.one('button.cell', cells('a.ts')[3]).className, 'cell');
      assert.equal(page.one<HTMLButtonElement>('button.cell', cells('a.ts')[3]).title, 'pin: a.ts → Seti');
    });

    it('sends the names typed as samples, one per line, and keeps the list open while it is redrawn', () => {
      page.show(preview());
      const details = page.one<HTMLDetailsElement>('details');
      assert.equal(page.one<HTMLTextAreaElement>('textarea', details).value, 'a.ts\nsrc/');
      details.open = true;

      page.type(page.one<HTMLTextAreaElement>('textarea', details), 'main.py\r\n\ntests/');
      page.click(page.button('updateSamples'));
      assert.deepEqual(page.last('samples'), { samples: ['main.py', '', 'tests/'], type: 'samples' });

      page.show(preview());
      assert.equal(page.one<HTMLDetailsElement>('details').open, true);
    });
  });

  describe('the pages of the colors', () => {
    const colors = (change: (state: MixerState) => void = () => undefined, on = 'colors') => {
      const state = mixerState();
      change(state);
      page.receive({ page: on, type: 'page' });
      page.show(state);
    };
    const colorLayer = (theme: string, ui: string, syntax: string, more: Record<string, unknown> = {}) =>
      ({ installed: true, kind: 'dark', label: theme, syntax, theme, ui, ...more });

    describe('the accent color', () => {
      const accent = (change: (state: MixerState) => void = () => undefined) => colors(change, 'accent');
      const hex = () => page.one<HTMLInputElement>('input.accent-hex');
      const picker = () => page.one<HTMLInputElement>('input.accent-picker');

      it('shows the Islands blue when no accent is set, without a way back to it', () => {
        accent();

        assert.equal(hex().value, '#3574f0');
        assert.equal(picker().value, '#3574f0');
        assert.deepEqual(page.all('.swatch.selected', page.section('accent')).map((swatch) => swatch.title), ['Blue #3574f0']);
        assert.equal(page.all('button', page.section('accent')).some((button) => button.textContent === 'accentReset'), false);
      });

      it('takes any #rrggbb color typed, and marks anything else', () => {
        accent();

        for (const color of ['#ff0000', '#57965c', '#000000', '#ABCDEF', ' #3574f0 ']) {
          page.type(hex(), color);
          assert.equal(hex().classList.contains('invalid'), false, color);
        }
        for (const color of ['#fff', 'ff0000', '#gg0000', 'red', '']) {
          page.type(hex(), color);
          assert.equal(hex().classList.contains('invalid'), true, color);
        }
      });

      it('previews the color typed after a moment, once, in lower case', () => {
        accent();

        page.type(hex(), '#FF00');
        page.type(hex(), '#FF0000');
        page.tick(149);
        assert.equal(page.sent('accentPreview').length, 0);
        page.tick(1);
        assert.deepEqual(page.sent('accentPreview'), [{ accent: '#ff0000', type: 'accentPreview' }]);

        page.type(hex(), '#ff0000');
        page.tick(150);
        assert.equal(page.sent('accentPreview').length, 1);
        assert.equal(page.pending, false);
      });

      it('previews the last color of the picker while it is dragged', () => {
        accent();

        for (const color of ['#110000', '#220000', '#330000']) {
          page.type(picker(), color);
          page.tick(50);
        }
        page.tick(150);

        assert.deepEqual(page.sent('accentPreview'), [{ accent: '#330000', type: 'accentPreview' }]);
      });

      it('keeps the color when the field is left or the picker closes, and no preview comes after it', () => {
        accent();

        page.type(hex(), '#FF0000', true);
        assert.deepEqual(page.last('accentColor'), { accent: '#ff0000', type: 'accentColor' });
        assert.equal(page.pending, true);
        assert.equal(hex().value, '#ff0000');
        assert.equal(picker().value, '#ff0000');
        page.tick(1000);
        assert.equal(page.sent('accentPreview').length, 0);

        page.type(picker(), '#57965c', true);
        assert.deepEqual(page.last('accentColor'), { accent: '#57965c', type: 'accentColor' });
        assert.deepEqual(page.all('.swatch.selected', page.section('accent')).map((swatch) => swatch.title), ['Green #57965c']);
      });

      it('keeps nothing of a color that is not #rrggbb', () => {
        accent();

        page.type(hex(), '#ff00', true);
        page.type(hex(), 'red', true);

        assert.equal(page.sent('accentColor').length, 0);
      });

      it('takes the color of a swatch', () => {
        accent();

        page.click(page.one('.swatch[title="Green #57965c"]'));

        assert.deepEqual(page.last('accentColor'), { accent: '#57965c', type: 'accentColor' });
        assert.equal(page.one('.swatch[title="Green #57965c"]').style.background, 'rgb(87, 150, 92)');
      });

      it('clears the setting for the Islands blue, typed or with the button back to it', () => {
        accent((state) => {
          state.colors.accent = '#ff0000';
        });
        assert.equal(hex().value, '#ff0000');

        page.click(page.button('accentReset'));
        assert.deepEqual(page.last('accentColor'), { accent: '', type: 'accentColor' });
        assert.equal(hex().value, '#3574f0');
        assert.equal(page.all('button', page.section('accent')).some((button) => button.textContent === 'accentReset'), false);

        page.type(hex(), '#ff0000', true);
        page.type(hex(), '#3574F0', true);
        assert.deepEqual(page.last('accentColor'), { accent: '', type: 'accentColor' });
      });

      it('sends the parts the accent also paints in the order of the choices', () => {
        accent((state) => {
          state.colors.accentTargets = ['tabs'];
        });
        const boxes = () => page.all<HTMLInputElement>('.accent-target input');
        assert.deepEqual(boxes().map((box) => box.checked), [false, true, false]);
        assert.deepEqual(page.all('.accent-target').map((target) => target.textContent), ['accentTargetControls', 'accentTargetTabs', 'accentTargetFolders']);

        page.setChecked(boxes()[2], true);
        page.setChecked(boxes()[0], true);
        assert.deepEqual(page.last('accentTargets'), { targets: ['controls', 'tabs', 'folders'], type: 'accentTargets' });

        page.setChecked(boxes()[1], false);
        assert.deepEqual(page.last('accentTargets'), { targets: ['controls', 'folders'], type: 'accentTargets' });
        assert.equal(page.pending, true);
      });
    });

    describe('the layers', () => {
      it('adds a layer on top for the interface and the syntax, with the kind of its theme', () => {
        colors();
        const add = page.one('.add', page.section('colorLayers'));
        assert.deepEqual(page.all<HTMLOptionElement>('option', add).map((option) => option.textContent), ['Dark Modern (dark)', 'Monokai (dark)', 'Light Modern (light)']);

        page.choose(page.one<HTMLSelectElement>('select', add), 'Monokai');
        page.click(page.button('addLayer', add));

        assert.deepEqual(page.last('colorLayers'), { layers: [{ syntax: 'override', theme: 'Monokai', ui: 'override' }], type: 'colorLayers' });
        assert.deepEqual(order(page, 'colorLayers'), ['Monokai', '*']);
        assert.deepEqual(row(page, 'colorLayers', 'Monokai').badges, ['dark']);
        assert.equal(page.saved?.places?.['colors:Monokai'], 'above');
      });

      it('sends the kind of Cool Islands a layer applies to only when one is chosen', () => {
        colors((state) => {
          state.colors.layers = [colorLayer('Monokai', 'fill', 'off', { applyTo: 'light' })];
        });
        const applyTo = () => page.one<HTMLSelectElement>('select', row(page, 'colorLayers', 'Monokai').tr);
        assert.equal(applyTo().value, 'light');
        assert.deepEqual(page.all<HTMLOptionElement>('option', applyTo()).map((option) => option.textContent), ['applyAuto', 'applyDark', 'applyLight', 'applyBoth']);

        page.choose(applyTo(), 'both');
        assert.deepEqual(page.last('colorLayers')?.layers, [{ applyTo: 'both', syntax: 'off', theme: 'Monokai', ui: 'fill' }]);

        page.choose(applyTo(), '');
        assert.deepEqual(page.last('colorLayers')?.layers, [{ syntax: 'off', theme: 'Monokai', ui: 'fill' }]);
      });

      it('moves and turns off its parts like the layers of the icons, in a list of its own', () => {
        colors((state) => {
          state.layers = [iconLayer('Monokai', 'off', 'off')];
          state.colors.layers = [colorLayer('Monokai', 'override', 'override'), colorLayer('Dark Modern', 'fill', 'fill')];
        });
        assert.deepEqual(order(page, 'colorLayers'), ['Monokai', '*', 'Dark Modern']);

        page.setChecked(row(page, 'colorLayers', 'Monokai').boxes[0], false);
        page.setChecked(row(page, 'colorLayers', 'Monokai').boxes[1], false);
        assert.deepEqual(page.saved?.places, { 'colors:Monokai': 'above' });

        page.click(page.button('moveDown', row(page, 'colorLayers', 'Monokai').tr));
        page.click(page.button('moveUp', row(page, 'colorLayers', 'Dark Modern').tr));
        page.click(page.button('moveUp', row(page, 'colorLayers', 'Dark Modern').tr));
        assert.deepEqual(order(page, 'colorLayers'), ['Dark Modern', '*', 'Monokai']);
        assert.deepEqual(page.last('colorLayers')?.layers, [
          { syntax: 'override', theme: 'Dark Modern', ui: 'override' },
          { syntax: 'off', theme: 'Monokai', ui: 'off' },
        ]);
        assert.equal(page.sent('layers').length, 0);
      });

      it('says so when no color theme can be mixed', () => {
        colors((state) => {
          state.colors.themes = [];
        });

        assert.equal(page.one('.empty', page.section('colorLayers')).textContent, 'noColorThemes');
        assert.equal(page.all('.add', page.section('colorByKey')).length, 0);
      });
    });

    describe('the colors given to one theme', () => {
      it('adds a key, replaces the same key, changes its theme and removes it', () => {
        colors();
        const add = () => page.one('.add', page.section('colorByKey'));
        assert.equal(page.one('.empty', page.section('colorByKey')).textContent, 'noColorByKey');

        page.type(page.one<HTMLInputElement>('input', add()), ' editor.background ');
        page.click(page.button('add', add()));
        page.type(page.one<HTMLInputElement>('input', add()), 'scope:comment');
        page.choose(page.one<HTMLSelectElement>('select', add()), 'Monokai');
        page.key(page.one<HTMLInputElement>('input', add()), 'Enter');
        assert.deepEqual(page.last('colorByKey')?.byKey, [{ key: 'editor.background', theme: 'Dark Modern' }, { key: 'scope:comment', theme: 'Monokai' }]);

        page.type(page.one<HTMLInputElement>('input', add()), 'editor.background');
        page.choose(page.one<HTMLSelectElement>('select', add()), 'Light Modern');
        page.click(page.button('add', add()));
        assert.deepEqual(page.last('colorByKey')?.byKey, [{ key: 'scope:comment', theme: 'Monokai' }, { key: 'editor.background', theme: 'Light Modern' }]);

        page.choose(page.one<HTMLSelectElement>('table.by-name select', page.section('colorByKey')), 'Dark Modern');
        assert.deepEqual(page.last('colorByKey')?.byKey, [{ key: 'scope:comment', theme: 'Dark Modern' }, { key: 'editor.background', theme: 'Light Modern' }]);

        page.click(page.button('remove', page.section('colorByKey')));
        assert.deepEqual(page.last('colorByKey')?.byKey, [{ key: 'editor.background', theme: 'Light Modern' }]);

        page.type(page.one<HTMLInputElement>('input', add()), '  ');
        page.click(page.button('add', add()));
        assert.equal(page.sent('colorByKey').length, 5);
      });
    });

    describe('the preview', () => {
      it('shows the colors and a line of code of each theme, the result apart', () => {
        colors((state) => {
          state.colors.previewColors = ['editor.background', 'focusBorder'];
          state.colors.preview = [
            {
              code: [[{ fontStyle: 'italic bold underline', foreground: '#cf8e6d', text: 'def' }, { text: ' total' }]],
              colors: { 'editor.background': '#191a1c', 'editor.foreground': '#bcbec4', focusBorder: null },
              id: 'result',
              label: 'Result',
            },
            { code: [[{ text: 'def' }]], colors: { 'editor.background': null, focusBorder: '#3574f0' }, id: 'base', label: 'Cool Islands' },
          ];
        });
        const table = page.one('table.preview.colors');

        assert.deepEqual(page.all('thead th', table).map((cell) => [cell.textContent, cell.className]), [['', ''], ['Result', 'result'], ['Cool Islands', '']]);
        const [code, background, border] = page.all('tbody tr', table);
        const block = page.one('td.result pre', code);
        assert.equal(block.style.background, 'rgb(25, 26, 28)');
        assert.equal(block.style.color, 'rgb(188, 190, 196)');
        const [keyword, name] = page.all('span', block);
        assert.deepEqual(
          [keyword.textContent, keyword.style.color, keyword.style.fontStyle, keyword.style.fontWeight, keyword.style.textDecoration],
          ['def', 'rgb(207, 142, 109)', 'italic', 'bold', 'underline'],
        );
        assert.deepEqual([name.textContent, name.style.color, name.style.fontStyle], [' total', '', '']);

        assert.deepEqual(page.all('.hex', background).map((cell) => cell.textContent), ['#191a1c', '–']);
        assert.deepEqual(page.all('.swatch', background).map((swatch) => swatch.className), ['swatch', 'swatch none']);
        assert.deepEqual(page.all('.hex', border).map((cell) => cell.textContent), ['–', '#3574f0']);
      });
    });
  });

  describe('the page of the product icons', () => {
    const product = (change: (state: MixerState) => void = () => undefined) => {
      const state = mixerState();
      change(state);
      page.receive({ page: 'product', type: 'page' });
      page.show(state);
    };

    it('adds a layer on top, and a layer has one part: used or not', () => {
      product();

      page.click(page.button('addLayer'));
      assert.deepEqual(page.last('productLayers'), { layers: [{ mode: 'override', theme: 'cool-material-product-icons' }], type: 'productLayers' });
      assert.deepEqual(order(page, 'productLayers'), ['Cool Material Icons', '*']);
      assert.equal(row(page, 'productLayers', 'Cool Islands Icons').base, true);

      page.click(page.button('moveDown', row(page, 'productLayers', 'Cool Material Icons').tr));
      assert.deepEqual(page.last('productLayers')?.layers, [{ mode: 'fill', theme: 'cool-material-product-icons' }]);

      page.setChecked(row(page, 'productLayers', 'Cool Material Icons').boxes[0], false);
      assert.deepEqual(page.last('productLayers')?.layers, [{ mode: 'off', theme: 'cool-material-product-icons' }]);
      assert.equal(page.saved?.places?.['product:cool-material-product-icons'], 'below');

      page.click(page.button('remove', row(page, 'productLayers', 'Cool Material Icons').tr));
      assert.deepEqual(page.last('productLayers')?.layers, []);
    });

    it('names the base after its column, and says so when no theme can be mixed', () => {
      product((state) => {
        state.product.columns = [];
        state.product.themes = [];
      });

      assert.deepEqual(order(page, 'productLayers'), ['*']);
      assert.equal(page.one('tr.base strong').textContent, 'Cool Islands Icons');
      assert.equal(page.one('.empty', page.section('productLayers')).textContent, 'noProductThemes');
      assert.equal(page.all('.add', page.section('productByName')).length, 0);
    });

    it('adds an icon given to one theme, replaces it, changes its theme and removes it', () => {
      product();
      const add = () => page.one('.add', page.section('productByName'));

      page.type(page.one<HTMLInputElement>('input', add()), ' debug-* ');
      page.key(page.one<HTMLInputElement>('input', add()), 'Enter');
      page.type(page.one<HTMLInputElement>('input', add()), 'debug-*');
      page.choose(page.one<HTMLSelectElement>('select', add()), 'fluent-icons');
      page.click(page.button('add', add()));
      assert.deepEqual(page.last('productByName')?.byName, [{ key: 'debug-*', theme: 'fluent-icons' }]);

      page.choose(page.one<HTMLSelectElement>('table.by-name select', page.section('productByName')), 'cool-material-product-icons');
      assert.deepEqual(page.last('productByName')?.byName, [{ key: 'debug-*', theme: 'cool-material-product-icons' }]);

      page.click(page.button('remove', page.section('productByName')));
      assert.deepEqual(page.last('productByName'), { byName: [], type: 'productByName' });

      page.type(page.one<HTMLInputElement>('input', add()), '');
      page.click(page.button('add', add()));
      assert.equal(page.sent('productByName').length, 4);
    });

    it('draws the glyph of each theme with its font, and a dash where VS Code keeps its own icon', () => {
      product((state) => {
        state.product.icons = ['explorer-view-icon', 'gear'];
        state.product.columns = [
          { glyphs: { 'explorer-view-icon': { character: '', font: 'islands' } }, id: 'result', label: 'Result' },
          { glyphs: { 'explorer-view-icon': { character: '', font: 'islands' }, gear: { character: '', font: 'islands' } }, id: 'base', label: 'Cool Islands Icons' },
        ];
      });
      const [explorer, gear] = page.all('tbody tr', page.one('table.preview'));

      const glyph = page.one('td.result .icon.glyph.product', explorer);
      assert.equal(glyph.textContent, '');
      assert.match(glyph.style.fontFamily, /^"?afi-islands"?$/);
      assert.deepEqual([page.one('td.result .icon', gear).textContent, page.one('td.result .icon', gear).title], ['–', 'vscodeIcon']);
      assert.equal(page.all('.icon.glyph', gear).length, 1);
    });
  });
});
