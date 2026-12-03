import { strict as assert } from 'node:assert';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { EXTENSION_KEY, ICON_THEME_ID, JSON_FILE_NAME, JSON_PRODUCT_FILE_NAME } from 'src/helpers/constants';
import { writeFileAtomic } from 'src/helpers/fsUtils';
import { glassIcon, glossyIcon, tileIcon } from 'src/icons/glass/glassIcons';
import { configChangeDetector } from 'src/services/ConfigChangeDetector';
import { configService } from 'src/services/ConfigService';

import { ConfigurationTarget, testState, workspace } from '../mocks/vscode';

import type { IconConfiguration } from 'src/models/IconConfiguration';

const repoRoot = join(__dirname, '..', '..');

/** Icon sources of the extension: the iconGenerator submodule and the icons of this fork */
const LINKED_FOLDERS = ['iconGenerator', 'assets'];

/**
 * Creates a fake installed extension: a copy of the built `dist` theme files and junctions to the icons.
 */
const createExtensionDirectory = (): string => {
  const extensionPath = mkdtempSync(join(tmpdir(), 'afi-test-'));
  for (const file of [JSON_FILE_NAME, JSON_PRODUCT_FILE_NAME]) {
    cpSync(join(repoRoot, 'dist', file), join(extensionPath, 'dist', file));
  }
  for (const folder of LINKED_FOLDERS) {
    symlinkSync(join(repoRoot, folder), join(extensionPath, folder), 'junction');
  }
  return extensionPath;
};

/** Content of the svg the theme uses for the given icon definition */
const readIcon = (theme: IconConfiguration, definition: string) => {
  const iconPath = theme.iconDefinitions?.[definition]?.iconPath;
  assert.ok(iconPath, `${definition} icon definition missing`);
  return readFileSync(join(testState.extensionPath, 'dist', iconPath), 'utf8');
};

/** existsSync with the exact case of the file name, as on Linux, even on Windows and macOS */
const existsWithCase = (path: string) => existsSync(path) && readdirSync(dirname(path)).includes(basename(path));

const readTheme = (): IconConfiguration =>
  JSON.parse(readFileSync(join(testState.extensionPath, 'dist', JSON_FILE_NAME), 'utf8'));

/** Simulates VS Code applying the given user settings and firing onDidChangeConfiguration */
const applySettings = async (settings: Record<string, unknown>) => {
  testState.config = { ...testState.config, ...settings };
  await configChangeDetector.listenForChanges();
};

describe('ConfigChangeDetector', () => {
  before(() => {
    assert.ok(existsSync(join(repoRoot, 'dist', JSON_FILE_NAME)), 'run `bun run build` first');
  });

  beforeEach(() => {
    testState.config = {};
    testState.extensionPath = createExtensionDirectory();
  });

  afterEach(() => {
    // remove the junctions first so the real icons are never touched
    for (const folder of LINKED_FOLDERS) {
      rmSync(join(testState.extensionPath, folder), { force: true, recursive: false });
    }
    rmSync(testState.extensionPath, { force: true, recursive: true });
  });

  describe('foldersAssociations (#74)', () => {
    it('applies a custom folder association', async () => {
      await applySettings({ foldersAssociations: { claude: 'tools' } });

      assert.equal(readTheme().folderNames?.claude, 'folder-tools');
      assert.equal(readTheme().folderNamesExpanded?.claude, 'folder-tools-open');
    });

    it('keeps the custom folder association when another setting changes', async () => {
      await applySettings({ foldersAssociations: { claude: 'tools' } });
      await applySettings({ opacity: 0.8 });

      assert.equal(readTheme().folderNames?.claude, 'folder-tools');
    });
  });

  describe('filesAssociations (#74)', () => {
    it('maps a custom extension and file name to the chosen icon', async () => {
      await applySettings({ filesAssociations: { '*.foo': 'typescript', 'special.txt': 'docker' } });

      const theme = readTheme();
      // the svg is typeScript.svg: the name typed in lower case is resolved to it
      assert.equal(theme.fileExtensions?.foo, 'typeScript');
      assert.equal(theme.fileNames?.['special.txt'], 'docker');
    });

    it('overrides a built-in file name association', async () => {
      await applySettings({ filesAssociations: { 'package.json': 'docker' } });

      assert.equal(readTheme().fileNames?.['package.json'], 'docker');
    });
  });

  describe('Korean names', () => {
    it('writes Korean file, extension and folder names in NFC, the form of the names in the explorer', async () => {
      const decomposed = (text: string) => text.normalize('NFD');
      await applySettings({
        filesAssociations: { [decomposed('*.한글')]: 'typescript', [decomposed('보고서.md')]: 'docker' },
        foldersAssociations: { [decomposed('도구')]: 'tools' },
      });

      const theme = readTheme();
      assert.equal(theme.fileNames?.['보고서.md'], 'docker');
      assert.equal(theme.fileExtensions?.['한글'], 'typeScript');
      assert.equal(theme.folderNames?.['도구'], 'folder-tools');
      assert.equal(theme.fileNames?.[decomposed('보고서.md')], undefined);
    });
  });

  describe('languagesAssociations', () => {
    it('maps a language id to the chosen icon', async () => {
      await applySettings({ languagesAssociations: { mylang: 'rust' } });

      assert.equal(readTheme().languageIds?.mylang, 'rust');
    });
  });

  describe('upstream icons', () => {
    it('includes associations synced from the JetBrains plugin', async () => {
      await applySettings({ opacity: 0.9 });

      const theme = readTheme();
      assert.equal(theme.fileNames?.['uv.lock'], 'uv');
      assert.equal(theme.fileExtensions?.typ, 'typst');
      assert.equal(theme.folderNames?.turborepo, 'folder-turborepo');
      for (const icon of ['uv', 'typst']) {
        const iconPath = theme.iconDefinitions?.[icon]?.iconPath;
        assert.ok(iconPath && existsSync(join(testState.extensionPath, 'dist', iconPath)), `${icon} svg missing`);
      }
    });
  });

  describe('activeIconPacks (#71)', () => {
    it('enables only the selected pack', async () => {
      await applySettings({ activeIconPacks: ['ngrx'] });

      const theme = readTheme();
      assert.equal(theme.fileNames?.['reducer.ts'], 'ngrx-reducers');
      assert.equal(theme.fileExtensions?.['component.ts'], undefined, 'angular pack should be disabled');
    });

    it('disables every pack when the list is empty', async () => {
      await applySettings({ activeIconPacks: [] });

      assert.equal(readTheme().fileExtensions?.['component.ts'], undefined);
    });
  });

  describe('saturation (#70)', () => {
    it('writes desaturated icons and points the theme at them', async () => {
      await applySettings({ saturation: 0 });

      const theme = readTheme();
      const iconName = theme.fileExtensions?.ts;
      assert.ok(iconName, 'no icon for .ts files');
      const iconPath = theme.iconDefinitions?.[iconName]?.iconPath;
      assert.ok(iconPath, `${iconName} icon definition missing`);
      const svgPath = join(testState.extensionPath, 'dist', iconPath);
      assert.ok(existsSync(svgPath), `${iconPath} was not written`);
      assert.match(readFileSync(svgPath, 'utf8'), /feColorMatrix type=.saturate. values=.0./);
    });

    it('keeps saturation when another setting changes', async () => {
      await applySettings({ saturation: 0.3 });
      await applySettings({ folderColor: '#ff0000' });

      assert.equal(readTheme().atomConfig?.saturation, 0.3);
    });
  });

  describe('change detection', () => {
    it('does not rewrite the theme when nothing changed', async () => {
      await applySettings({ opacity: 0.5 });
      const themePath = join(testState.extensionPath, 'dist', JSON_FILE_NAME);
      const before = statSync(themePath).mtimeMs;

      await applySettings({});

      assert.equal(statSync(themePath).mtimeMs, before);
    });

    // writing the thousands of icons again blocked the extension host for seconds (fork #28)
    it('does not write the icons again when a setting that does not change them changes', async () => {
      await applySettings({ opacity: 0.5 });
      const iconPath = readTheme().iconDefinitions?.[readTheme().fileExtensions?.ts ?? '']?.iconPath;
      assert.ok(iconPath, 'no icon for .ts files');
      const svgPath = join(testState.extensionPath, 'dist', iconPath);
      const past = new Date('2020-01-01');
      utimesSync(svgPath, past, past);

      await applySettings({ filesAssociations: { 'keys.txt': 'secret' } });

      assert.equal(readTheme().iconDefinitions?.[readTheme().fileExtensions?.ts ?? '']?.iconPath, iconPath);
      assert.equal(statSync(svgPath).mtimeMs, past.getTime());
    });

    it('removes the icons written for previous filter settings', async () => {
      const filesFolder = join(testState.extensionPath, 'dist', 'files');
      const hashed = () => readdirSync(filesFolder).filter((file) => file.includes('~'));

      await applySettings({ opacity: 0.5 });
      const first = hashed();
      assert.ok(first.length > 0, 'no icon written for the opacity');

      await applySettings({ opacity: 0.6 });
      const second = hashed();
      assert.ok(second.length > 0, 'no icon written for the new opacity');
      assert.ok(first.every((file) => !second.includes(file)), 'the icons were not renamed');
      assert.equal(second.length, first.length, 'the icons of the previous opacity are left');

      await applySettings({ opacity: 1 });
      assert.deepEqual(hashed(), []);
    });
  });

  describe('theme integrity', () => {
    /** Mappings of the current theme whose svg does not exist (with the exact case) */
    const findBrokenMappings = () => {
      const theme = readTheme();
      const broken: string[] = [];
      for (const [variant, config] of [['base', theme], ['light', theme.light], ['highContrast', theme.highContrast]] as const) {
        for (const key of ['file', 'folder', 'folderExpanded', 'rootFolder', 'rootFolderExpanded'] as const) {
          const icon = config?.[key];
          if (typeof icon === 'string') checkIcon(theme, icon, `${variant}.${key}`, broken);
        }
        for (const key of ['fileExtensions', 'fileNames', 'languageIds', 'folderNames', 'folderNamesExpanded'] as const) {
          for (const [entry, icon] of Object.entries(config?.[key] ?? {})) {
            checkIcon(theme, icon, `${variant}.${key}.${entry}`, broken);
          }
        }
      }
      return broken;
    };

    const checkIcon = (theme: IconConfiguration, icon: string, label: string, broken: string[]) => {
      const iconPath = theme.iconDefinitions?.[icon]?.iconPath;
      if (!iconPath || !existsWithCase(join(testState.extensionPath, 'dist', iconPath))) {
        broken.push(`${label} -> ${icon}`);
      }
    };

    it('points every mapping to an icon definition whose svg exists', async () => {
      await applySettings({ opacity: 0.9 });

      assert.deepEqual(findBrokenMappings(), []);
    });

    it('does the same with every icon pack and the classic folders', async () => {
      const packs = ['angular', 'angular2', 'css', 'nest', 'next', 'ngrx', 'phalcon', 'rails', 'react', 'recoil', 'redux', 'tests', 'volt', 'vue', 'vuex'];
      await applySettings({ activeIconPacks: packs, folderTheme: 'classic' });

      assert.deepEqual(findBrokenMappings(), []);
    });

    it('leaves a name with the icon it had when the settings give it an icon that does not exist', async () => {
      await applySettings({ opacity: 0.9 });
      const before = readTheme();

      await applySettings({
        filesAssociations: { '*.foo': 'no-such-icon', '*.ts': 'no-such-icon', 'package.json': '../../../package', 'special.txt': 'docker' },
        foldersAssociations: { claude: 'tools', src: 'no-such-icon' },
        languagesAssociations: { mylang: 'rust', python: 'no-such-icon' },
      });

      const theme = readTheme();
      assert.deepEqual(findBrokenMappings(), []);
      assert.equal(theme.fileExtensions?.foo, undefined);
      assert.equal(theme.fileExtensions?.ts, before.fileExtensions?.ts);
      assert.equal(theme.fileNames?.['package.json'], before.fileNames?.['package.json']);
      assert.equal(theme.folderNames?.src, before.folderNames?.src);
      assert.equal(theme.languageIds?.python, before.languageIds?.python);
      assert.equal(theme.iconDefinitions?.['no-such-icon'], undefined);
      assert.equal(theme.iconDefinitions?.['folder-no-such-icon'], undefined);
      // the names next to them are still given their icon
      assert.equal(theme.fileNames?.['special.txt'], 'docker');
      assert.equal(theme.folderNames?.claude, 'folder-tools');
      assert.equal(theme.languageIds?.mylang, 'rust');
    });

    it('generates the theme from settings of the wrong type, as if they were not set', async () => {
      await applySettings({ activeIconPacks: 5, filesAssociations: ['a'], folderTheme: 3, foldersAssociations: 'x', iconStyle: 'neon', opacity: -1 });

      const theme = readTheme();
      assert.deepEqual(findBrokenMappings(), []);
      assert.equal(theme.fileNames?.['0'], undefined);
      assert.ok(theme.folderNames?.src, 'the folders keep their icons');
      // an opacity of -1 is an opacity of 0, not an attribute the icons are hidden by for another reason
      assert.match(readIcon(theme, theme.file ?? ''), /<svg opacity="0"/);
    });
  });

  describe('light theme variants', () => {
    it('uses the _dark icon in dark themes and the plain icon in light themes', async () => {
      await applySettings({ opacity: 0.9 });

      const theme = readTheme();
      assert.equal(theme.fileExtensions?.['test.js'], 'testjs_dark');
      assert.equal(theme.light?.fileExtensions?.['test.js'], 'testjs');
      assert.equal(theme.languageIds?.csound, 'csound_dark');
      assert.equal(theme.light?.languageIds?.csound, 'csound');
    });
  });

  describe('language icons', () => {
    it('defines language icons that no file association uses', async () => {
      await applySettings({ opacity: 0.9 });

      const theme = readTheme();
      assert.equal(theme.languageIds?.bower, 'bower');
      assert.equal(theme.languageIds?.gruntfile, 'gruntfile');
      assert.equal(theme.languageIds?.dtd, 'markup');
    });

    it('finds a bundled icon typed in another case (svg names are case-sensitive on Linux)', async () => {
      await applySettings({
        filesAssociations: { '*.foo': 'githubactions' },
        languagesAssociations: { mylang: 'GROOVYFILE' },
      });

      const theme = readTheme();
      assert.equal(theme.fileExtensions?.foo, 'githubActions');
      assert.equal(theme.languageIds?.mylang, 'groovyFile');
    });

    it('keeps the case of custom language ids', async () => {
      await applySettings({ languagesAssociations: { MyLang: 'rust' } });

      assert.equal(readTheme().languageIds?.MyLang, 'rust');
    });

    it('accepts a custom SVG file', async () => {
      const directory = mkdtempSync(join(tmpdir(), 'afi-lang-'));
      try {
        writeFileSync(join(directory, 'lang.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#abcdef"/></svg>');
        await applySettings({ languagesAssociations: { mylang: join(directory, 'lang.svg') } });

        const theme = readTheme();
        const name = theme.languageIds?.mylang ?? '';
        assert.match(name, /^custom-lang-/);
        assert.match(readIcon(theme, name), /#abcdef/);
      } finally {
        rmSync(directory, { force: true, recursive: true });
      }
    });
  });

  describe('PyCharm icon pack', () => {
    it('gives every Python file the PyCharm Python icon, like PyCharm', async () => {
      await applySettings({ opacity: 0.9 });

      const theme = readTheme();
      for (const extension of ['py', 'pyi', 'test.py']) {
        assert.equal(theme.fileExtensions?.[extension], 'pycharm-python_dark', extension);
        assert.equal(theme.light?.fileExtensions?.[extension], 'pycharm-python', extension);
      }
      // `urls.py` is the Django icon in the icon plugin; the names with a role get its mark on the Python icon
      assert.equal(theme.fileNames?.['urls.py'], 'pycharm-python_dark');
      assert.equal(theme.fileNames?.['manage.py'], 'role-run-pycharm-python_dark');
      assert.equal(theme.fileNames?.['__init__.py'], 'role-package-pycharm-python_dark');
      assert.equal(theme.languageIds?.python, 'pycharm-python_dark');
      assert.match(readIcon(theme, 'pycharm-python_dark'), /#548AF7/);
    });

    it('keeps the Atom icons when the pack is disabled', async () => {
      await applySettings({ activeIconPacks: ['angular', 'rails', 'tests'] });

      const theme = readTheme();
      assert.equal(theme.fileExtensions?.py, 'python');
      assert.equal(theme.fileNames?.['manage.py'], 'djangoconfig');
    });

    it('lets a custom association win', async () => {
      await applySettings({ filesAssociations: { 'manage.py': 'docker' } });

      assert.equal(readTheme().fileNames?.['manage.py'], 'docker');
    });
  });

  describe('roleMarks', () => {
    const roleIcons = () => readdirSync(join(testState.extensionPath, 'dist', 'files')).filter((file) => file.startsWith('role-'));

    it('gives every Python file the Python icon alone when off, and removes the icons with a mark', async () => {
      await applySettings({ opacity: 0.9 });
      assert.ok(roleIcons().length > 0);

      await applySettings({ opacity: 0.9, roleMarks: false });
      const theme = readTheme();
      for (const name of ['manage.py', '__init__.py']) assert.equal(theme.fileNames?.[name], 'pycharm-python_dark', name);
      assert.equal(theme.fileNames?.['main.go'], undefined);
      assert.equal(theme.atomConfig?.roleMarks, false);
      assert.deepEqual(Object.keys(theme.iconDefinitions ?? {}).filter((name) => name.startsWith('role-')), []);
      assert.deepEqual(roleIcons(), []);
    });

    it('names the icons with a mark with the hash of the filter settings', async () => {
      await applySettings({ opacity: 0.9 });

      const theme = readTheme();
      const definition = theme.fileNames?.['main.go'];
      assert.equal(definition, 'role-run-go');
      assert.match(theme.iconDefinitions?.[definition ?? '']?.iconPath ?? '', /\/files\/role-run-go~-?\d+\.svg$/);
      assert.match(readIcon(theme, 'role-run-go'), /opacity="0\.9"/);
    });

    it('keeps the icon a name has of its own, and the icon the user gave a name', async () => {
      // without the pycharm pack, `manage.py` is the Django icon of the icon plugin
      await applySettings({ activeIconPacks: ['angular', 'rails', 'tests'], filesAssociations: { 'main.go': 'docker' } });

      const theme = readTheme();
      assert.equal(theme.fileNames?.['manage.py'], 'djangoconfig');
      assert.equal(theme.fileNames?.['main.py'], 'role-run-python');
      assert.equal(theme.fileNames?.['main.go'], 'docker');
    });

    it('leaves a name whose extension has an svg of the user as its icon without a mark', async () => {
      const custom = join(testState.extensionPath, 'mine.svg');
      writeFileSync(custom, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="#ff0000" d="M0 0h16v16H0z"/></svg>');
      await applySettings({ filesAssociations: { '*.go': custom } });

      const theme = readTheme();
      assert.match(theme.fileExtensions?.go ?? '', /^custom-/);
      assert.equal(theme.fileNames?.['main.go'], undefined);
    });
  });

  describe('Tests icon pack', () => {
    it('shows the test icons by default', async () => {
      await applySettings({ opacity: 0.9 });

      assert.equal(readTheme().fileExtensions?.['test.ts'], 'testts');
      assert.equal(readTheme().fileExtensions?.['spec.go'], 'testgo');
    });

    it('hides them when the pack is disabled', async () => {
      await applySettings({ activeIconPacks: ['angular'] });

      assert.equal(readTheme().fileExtensions?.['test.ts'], undefined);
    });
  });

  describe('CSS icon pack', () => {
    it('replaces the css icon, including its light variant', async () => {
      await applySettings({ activeIconPacks: ['css'] });

      const theme = readTheme();
      assert.equal(theme.fileExtensions?.css, 'css2');
      assert.equal(theme.light?.fileExtensions?.css, undefined);
    });

    it('keeps the base css icon when disabled', async () => {
      await applySettings({ opacity: 0.9 });

      assert.notEqual(readTheme().fileExtensions?.css, 'css2');
    });
  });

  describe('monochrome', () => {
    it('recolors the icons with the hue of the chosen color', async () => {
      await applySettings({ monochrome: true, monochromeColor: '#ff0000' });

      const theme = readTheme();
      const svg = readIcon(theme, theme.fileExtensions?.ts ?? '');
      const colors = [...svg.matchAll(/fill="#([\dA-Fa-f]{6})"/g)].map(([, hex]) => hex.toLowerCase());
      assert.ok(colors.length > 0, 'no fill color in the ts icon');
      for (const hex of colors) {
        // red hue: the green and blue channels are equal
        assert.equal(hex.slice(2, 4), hex.slice(4, 6), `#${hex} is not a shade of red`);
      }
    });

    it('ignores the color while disabled', async () => {
      await applySettings({ monochromeColor: '#ff0000' });

      assert.equal(readTheme().atomConfig?.monochrome, false);
    });
  });

  describe('hideFileIcons', () => {
    it('removes the file icons and keeps the folder icons', async () => {
      await applySettings({ hideFileIcons: true });

      const theme = readTheme();
      assert.equal(theme.file, undefined);
      assert.deepEqual(theme.fileExtensions, {});
      assert.deepEqual(theme.languageIds ?? {}, {});
      assert.equal(theme.folderNames?.src, 'folder-src');
    });
  });

  describe('custom SVG icons', () => {
    let iconsDirectory = '';

    beforeEach(() => {
      iconsDirectory = mkdtempSync(join(tmpdir(), 'afi-icons-'));
      writeFileSync(join(iconsDirectory, 'foo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#123456"/></svg>');
      writeFileSync(join(iconsDirectory, 'foo-open.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#654321"/></svg>');
    });

    afterEach(() => rmSync(iconsDirectory, { force: true, recursive: true }));

    it('copies a custom file icon and associates it', async () => {
      await applySettings({ filesAssociations: { '*.foo': join(iconsDirectory, 'foo.svg') } });

      const theme = readTheme();
      const name = theme.fileExtensions?.foo ?? '';
      assert.match(name, /^custom-foo-/);
      assert.match(readIcon(theme, name), /#123456/);
    });

    it('draws a custom file icon in the glass style, and leaves a custom folder icon as it is drawn', async () => {
      const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="#123456" d="M0 0h16v16H0z"/></svg>';
      writeFileSync(join(iconsDirectory, 'foo.svg'), icon);
      await applySettings({
        filesAssociations: { '*.foo': join(iconsDirectory, 'foo.svg') },
        foldersAssociations: { recipes: join(iconsDirectory, 'foo.svg') },
      });

      const theme = readTheme();
      assert.equal(readIcon(theme, theme.fileExtensions?.foo ?? ''), glassIcon(icon, 'file'));
      assert.equal(readIcon(theme, theme.folderNames?.recipes ?? ''), icon);
    });

    it('uses the -open sibling for expanded folders', async () => {
      await applySettings({ foldersAssociations: { recipes: join(iconsDirectory, 'foo.svg') } });

      const theme = readTheme();
      assert.match(readIcon(theme, theme.folderNames?.recipes ?? ''), /#123456/);
      assert.match(readIcon(theme, theme.folderNamesExpanded?.recipes ?? ''), /#654321/);
    });

    it('ignores a missing file', async () => {
      await applySettings({ filesAssociations: { '*.foo': join(iconsDirectory, 'missing.svg') } });

      assert.equal(readTheme().fileExtensions?.foo, undefined);
    });
  });

  describe('iconThemeLayers, iconThemeByName', () => {
    const SVG = (color: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="${color}" d="M0 0h16v16H0z"/></svg>`;

    /** A fake installed icon theme extension, like PKief.material-icon-theme */
    const fallbackTheme = {
      fileExtensions: { 'foo.zzq2': 'fb-file', py: 'fb-python', 'test.py': 'fb-python', zzq: 'fb-file' },
      fileNames: {
        'gone.zzz': 'fb-missing',
        'package.json': 'fb-file',
        'pic.zzz': 'fb-png',
        'sub/zz-unknown2': 'fb-file',
        'zz-unknown': 'fb-file',
        zzbuildfile: 'fb-file',
        zzbuildfile2: 'fb-file',
      },
      folderNames: { '.github/fb-sub': 'fb-folder', 'fb-folder': 'fb-folder', src: 'fb-folder' },
      folderNamesExpanded: { 'fb-folder': 'fb-folder-open', src: 'fb-folder-open' },
      iconDefinitions: {
        'fb-file': { iconPath: './../icons/fb-file.svg' },
        'fb-file-light': { iconPath: './../icons/fb-file-light.svg' },
        'fb-folder': { iconPath: './../icons/fb-folder.svg' },
        'fb-folder-open': { iconPath: './../icons/fb-folder-open.svg' },
        'fb-lang': { iconPath: './../icons/fb-lang.svg' },
        'fb-missing': { iconPath: './../icons/fb-missing.svg' },
        'fb-png': { iconPath: './../icons/fb-png.png' },
        'fb-python': { iconPath: './../icons/fb-python.svg' },
      },
      languageIds: { 'fb-lang': 'fb-lang', python: 'fb-python' },
      light: { fileNames: { 'zz-unknown': 'fb-file-light' } },
    };

    /** Folders of the fake installed themes */
    let themePaths: string[] = [];
    /** Json of the last installed fake theme */
    let fallbackJson: string;

    /**
     * Installs a fake icon theme extension next to the others, its svg icons filled with the given color.
     * The first one also declares that zzbuildfile is a Python file: this theme shows it with its Python language icon.
     */
    const installTheme = (themeId = 'material-icon-theme', json: object = fallbackTheme, color = '#123456') => {
      const themePath = mkdtempSync(join(tmpdir(), 'afi-layer-'));
      themePaths.push(themePath);
      fallbackJson = join(themePath, 'dist', 'material-icons.json');
      for (const name of Object.keys(fallbackTheme.iconDefinitions).filter((key) => !['fb-missing', 'fb-png'].includes(key))) {
        writeFileAtomic(join(themePath, 'icons', `${name}.svg`), SVG(color));
      }
      writeFileAtomic(join(themePath, 'icons', 'fb-png.png'), 'not an svg');
      writeFileAtomic(fallbackJson, JSON.stringify(json));

      if (testState.extensions.length === 0) {
        testState.extensions.push({
          extensionPath: themePath,
          id: 'test.languages',
          packageJSON: { contributes: { languages: [{ filenames: ['ZZBuildFile'], id: 'python' }] } },
        });
      }
      testState.extensions.push({
        extensionPath: themePath,
        id: `test.${themeId}`,
        packageJSON: {
          contributes: { iconThemes: [{ id: themeId, path: './dist/material-icons.json' }] },
          version: '5.0.0',
        },
      });
    };
    const installFallbackTheme = (themeId = 'material-icon-theme') => installTheme(themeId);

    /** The theme generated with the default settings and without any other theme */
    const ownTheme = async () => {
      testState.extensions = [];
      await applySettings({ opacity: 0.99 });
      await applySettings({ opacity: undefined });
      return readTheme();
    };

    /**
     * Color of the svg of the icon the theme gives to a name of one of its maps: of its path, since a file icon is
     * on the tile of the glass style
     */
    const colorOf = (theme: IconConfiguration, definition: string | undefined) =>
      /<path fill="(#\w+)"/.exec(readIcon(theme, definition ?? ''))?.[1];

    /**
     * The keys of the maps that differ from another key only in case, in the base section and the variants: VS Code
     * compares the names in lower case (not the language ids) and makes one CSS selector of them, whose icon is then
     * that of the rule it writes last
     */
    const caseClashes = (theme: IconConfiguration) =>
      (['base', 'light', 'highContrast'] as const).flatMap((section) => {
        const maps = section === 'base' ? theme : theme[section];
        return (['fileExtensions', 'fileNames', 'folderNames', 'folderNamesExpanded', 'rootFolderNames', 'rootFolderNamesExpanded'] as const).flatMap((map) => {
          const seen = new Set<string>();
          return Object.keys(maps?.[map] ?? {}).flatMap((key) => {
            const name = key.toLowerCase();
            if (!seen.has(name)) seen.add(name);
            else return [`${section} ${map} ${key}`];
            return [];
          });
        });
      });

    beforeEach(() => {
      testState.extensions = [];
    });

    afterEach(() => {
      testState.extensions = [];
      for (const themePath of themePaths) rmSync(themePath, { force: true, recursive: true });
      themePaths = [];
    });

    it('gives the names this theme does not know the icon of a fill layer', async () => {
      installFallbackTheme();
      await configChangeDetector.listenForChanges();
      const theme = readTheme();

      const definition = theme.fileNames?.['zz-unknown'];
      assert.ok(definition, 'zz-unknown not mapped');
      // a file icon of another theme is drawn as glass, like the file icons of this theme
      assert.equal(readIcon(theme, definition), glassIcon(SVG('#123456'), 'file'));
      assert.equal(theme.fileNames?.['sub/zz-unknown2'], definition);
      assert.equal(theme.fileNames?.zzbuildfile2, definition);
      assert.equal(theme.fileExtensions?.zzq, definition);
      assert.equal(theme.fileExtensions?.['foo.zzq2'], definition);
      assert.ok(theme.languageIds?.['fb-lang']);
      // the light variant of the layer
      assert.ok(theme.light?.fileNames?.['zz-unknown']);
      assert.notEqual(theme.light?.fileNames?.['zz-unknown'], definition);
    });

    it('keeps the icon of this theme for every name it knows, by name, extension or language', async () => {
      const own = await ownTheme();
      installFallbackTheme();
      await configChangeDetector.listenForChanges();
      const theme = readTheme();

      assert.equal(theme.fileNames?.['package.json'], own.fileNames?.['package.json']);
      assert.equal(theme.fileExtensions?.py, own.fileExtensions?.py);
      assert.equal(theme.fileExtensions?.['test.py'], own.fileExtensions?.['test.py']);
      assert.equal(theme.languageIds?.python, own.languageIds?.python);
      // a Python file by its name keeps the Python language icon of this theme
      assert.equal(theme.fileNames?.zzbuildfile, undefined);
      assert.equal(theme.folderNames?.src, own.folderNames?.src);
      assert.equal(theme.folderNamesExpanded?.src, own.folderNamesExpanded?.src);
      assert.equal(theme.file, own.file);
      assert.equal(theme.folder, own.folder);
    });

    it('knows a name of this theme in any case, and a language id only in its own case, for a fill layer', async () => {
      const own = await ownTheme();
      assert.ok(own.folderNames?.['META-INF'] && own.folderNamesExpanded?.['META-INF'], 'META-INF is no longer in this theme');
      assert.ok(own.languageIds?.testOutput, 'testOutput is no longer in this theme');
      // like Material Icon Theme: `meta-inf` (folder-config) would win over `META-INF` (folder-idea) in VS Code
      installTheme('material-icon-theme', {
        ...fallbackTheme,
        fileExtensions: { PY: 'fb-python', ZZQ: 'fb-file' },
        fileNames: { 'PACKAGE.JSON': 'fb-file', 'ZZ-Unknown': 'fb-file' },
        folderNames: { '.META-INF': 'fb-folder', 'FB-Folder': 'fb-folder', 'meta-inf': 'fb-folder' },
        folderNamesExpanded: { 'META-inf': 'fb-folder-open', 'meta-inf': 'fb-folder-open' },
        languageIds: { Python: 'fb-lang', testOutput: 'fb-lang' },
        light: { folderNames: { 'meta-inf': 'fb-folder' } },
      });
      await configChangeDetector.listenForChanges();
      const theme = readTheme();

      assert.deepEqual(caseClashes(theme), []);
      for (const name of ['META-INF', '.META-INF']) {
        assert.equal(theme.folderNames?.[name], own.folderNames?.[name], name);
        assert.equal(theme.folderNamesExpanded?.[name], own.folderNamesExpanded?.[name], name);
        assert.equal(theme.light?.folderNames?.[name], own.light?.folderNames?.[name], name);
      }
      assert.equal(theme.folderNames?.['meta-inf'], undefined);
      assert.equal(theme.folderNamesExpanded?.['meta-inf'], undefined);
      assert.equal(theme.light?.folderNames?.['meta-inf'], undefined);
      assert.equal(theme.fileNames?.['package.json'], own.fileNames?.['package.json']);
      assert.equal(theme.fileExtensions?.py, own.fileExtensions?.py);
      // the names this theme does not know, with their key as VS Code compares it
      assert.ok(theme.folderNames?.['fb-folder']?.startsWith('layer-'));
      assert.ok(theme.fileNames?.['zz-unknown']?.startsWith('layer-'));
      assert.ok(theme.fileExtensions?.zzq?.startsWith('layer-'));
      // language ids are case-sensitive in VS Code: `Python` is another language, `testOutput` the one of this theme
      assert.ok(theme.languageIds?.Python?.startsWith('layer-'), theme.languageIds?.Python);
      assert.equal(theme.languageIds?.python, own.languageIds?.python);
      assert.equal(theme.languageIds?.testOutput, own.languageIds?.testOutput);
      assert.equal(theme.languageIds?.testoutput, undefined);
    });

    it('gives the folders this theme does not know the icons of a fill layer', async () => {
      installFallbackTheme();
      await configChangeDetector.listenForChanges();
      const theme = readTheme();

      assert.ok(theme.folderNames?.['fb-folder']);
      assert.ok(theme.folderNames?.['.github/fb-sub']);
      assert.ok(theme.folderNamesExpanded?.['fb-folder']);
      assert.notEqual(theme.folderNamesExpanded?.['fb-folder'], theme.folderNames?.['fb-folder']);
      // a folder icon of another theme is a whole drawing: not one the glass style can make a glass folder of
      assert.equal(readIcon(theme, theme.folderNames?.['fb-folder'] ?? ''), SVG('#123456'));
    });

    it('keeps the file icons of a layer as they are drawn with the flat icon style', async () => {
      installFallbackTheme();
      await applySettings({ iconStyle: 'flat' });
      const theme = readTheme();

      assert.equal(readIcon(theme, theme.fileNames?.['zz-unknown'] ?? ''), SVG('#123456'));
      assert.equal(readIcon(theme, theme.folderNames?.['fb-folder'] ?? ''), SVG('#123456'));
    });

    it('shades the file icons of a layer with the glossy icon style, and keeps its folder icons', async () => {
      installFallbackTheme();
      await applySettings({ iconStyle: 'glossy' });
      const theme = readTheme();

      assert.equal(readIcon(theme, theme.fileNames?.['zz-unknown'] ?? ''), glossyIcon(SVG('#123456'), 'file'));
      assert.equal(readIcon(theme, theme.folderNames?.['fb-folder'] ?? ''), SVG('#123456'));
    });

    it('puts the file icons of a layer on a tile with the tile icon style, and keeps its folder icons', async () => {
      installFallbackTheme();
      await applySettings({ iconStyle: 'tile' });
      const theme = readTheme();

      assert.equal(readIcon(theme, theme.fileNames?.['zz-unknown'] ?? ''), tileIcon(SVG('#123456'), 'file'));
      assert.equal(readIcon(theme, theme.folderNames?.['fb-folder'] ?? ''), SVG('#123456'));
    });

    it('adds no folder with the classic folder theme and no file with hidden file icons', async () => {
      installFallbackTheme();
      await applySettings({ folderTheme: 'classic', hideFileIcons: true });
      const theme = readTheme();

      assert.equal(theme.folderNames?.['fb-folder'], undefined);
      assert.equal(theme.fileNames?.['zz-unknown'], undefined);
      assert.equal(theme.languageIds?.['fb-lang'], undefined);
    });

    it('skips the icons that are missing or are not svg files', async () => {
      installFallbackTheme();
      await configChangeDetector.listenForChanges();
      const theme = readTheme();

      assert.equal(theme.fileNames?.['gone.zzz'], undefined);
      assert.equal(theme.fileNames?.['pic.zzz'], undefined);
      for (const definition of Object.values(theme.iconDefinitions ?? {})) {
        assert.ok(existsSync(join(testState.extensionPath, 'dist', definition.iconPath ?? '')), definition.iconPath);
      }
    });

    // docs/MAINTENANCE.md, 1. 보안, rule 2: VS Code loads no icon from outside the folder of the extension of a theme
    it('skips the icons outside the folder of the extension of the theme, like missing ones', async () => {
      const outside = mkdtempSync(join(tmpdir(), 'afi-outside-'));
      themePaths.push(outside);
      writeFileAtomic(join(outside, 'secret.svg'), SVG('#abcdef'));
      installTheme('material-icon-theme', {
        ...fallbackTheme,
        fileNames: { ...fallbackTheme.fileNames, 'absolute.zzz': 'fb-absolute', 'escape.zzz': 'fb-escape' },
        iconDefinitions: {
          ...fallbackTheme.iconDefinitions,
          'fb-absolute': { iconPath: join(outside, 'secret.svg') },
          // from <extension>/dist to the other folder of the temporary folder
          'fb-escape': { iconPath: `../../${basename(outside)}/secret.svg` },
        },
      });
      await configChangeDetector.listenForChanges();
      const theme = readTheme();

      assert.equal(theme.fileNames?.['escape.zzz'], undefined);
      assert.equal(theme.fileNames?.['absolute.zzz'], undefined);
      // `./../icons` from the folder of the theme json is still in the extension
      assert.equal(readIcon(theme, theme.fileNames?.['zz-unknown'] ?? ''), glassIcon(SVG('#123456'), 'file'));
      const layers = join(testState.extensionPath, 'dist', 'layers');
      for (const file of readdirSync(layers, { withFileTypes: true }).filter((entry) => entry.isFile())) {
        assert.ok(!readFileSync(join(layers, file.name), 'utf8').includes('#abcdef'), file.name);
      }
    });

    it('applies the filters of this theme to the icons of the other themes', async () => {
      installFallbackTheme();
      await applySettings({ opacity: 0.5 });
      const theme = readTheme();

      const icon = readIcon(theme, theme.fileNames?.['zz-unknown'] ?? '');
      assert.notEqual(icon, glassIcon(SVG('#123456'), 'file'));
      assert.match(icon, /^<svg opacity="0.5"/);
    });

    it('removes the icons of the other themes when the layers are emptied', async () => {
      installFallbackTheme();
      await configChangeDetector.listenForChanges();
      assert.ok(readTheme().fileNames?.['zz-unknown']);

      await applySettings({ iconThemeLayers: [] });
      const theme = readTheme();
      assert.equal(theme.fileNames?.['zz-unknown'], undefined);
      assert.ok(!Object.keys(theme.iconDefinitions ?? {}).some((key) => key.startsWith('layer-')));
      assert.deepEqual(readdirSync(join(testState.extensionPath, 'dist', 'layers')), []);
    });

    it('uses another installed theme given by its id, and ignores an id that is not installed', async () => {
      installFallbackTheme('other-icons');
      await configChangeDetector.listenForChanges();
      assert.equal(readTheme().fileNames?.['zz-unknown'], undefined);

      await applySettings({ iconThemeLayers: ['not-installed', { theme: 'other-icons' }] });
      assert.ok(readTheme().fileNames?.['zz-unknown']);
    });

    it('fills with the first listed theme first', async () => {
      installTheme('first', fallbackTheme, '#111111');
      installTheme('second', { ...fallbackTheme, fileNames: { 'zz-second': 'fb-file', 'zz-unknown': 'fb-file' } }, '#222222');
      await applySettings({ iconThemeLayers: ['first', 'second'] });
      const theme = readTheme();

      assert.equal(colorOf(theme, theme.fileNames?.['zz-unknown']), '#111111');
      // the names only the second one knows
      assert.equal(colorOf(theme, theme.fileNames?.['zz-second']), '#222222');
    });

    it('gives the icons of an override layer to every name it knows, and keeps the folders when they are off', async () => {
      const own = await ownTheme();
      installTheme('material-icon-theme', { ...fallbackTheme, file: 'fb-file', folder: 'fb-folder' });
      await applySettings({ iconThemeLayers: [{ files: 'override', folders: 'off', theme: 'material-icon-theme' }] });
      const theme = readTheme();

      const python = theme.fileExtensions?.py;
      assert.ok(python?.startsWith('layer-'), python);
      assert.equal(theme.fileExtensions?.['test.py'], python);
      assert.equal(theme.languageIds?.python, python);
      assert.ok(theme.fileNames?.['package.json']?.startsWith('layer-'));
      // a name only this theme knows keeps its icon
      assert.equal(theme.fileExtensions?.ts, own.fileExtensions?.ts);
      assert.ok(theme.file?.startsWith('layer-'));
      // folders off
      assert.equal(theme.folderNames?.src, own.folderNames?.src);
      assert.equal(theme.folderNames?.['fb-folder'], undefined);
      assert.equal(theme.folder, own.folder);
    });

    it('mixes in the original Atom Material Icons, whose theme has the earlier id of this theme, and not this theme', async () => {
      const own = await ownTheme();
      installTheme(EXTENSION_KEY, { ...fallbackTheme, file: 'fb-file', folder: 'fb-folder' });
      await applySettings({ iconThemeLayers: [{ files: 'override', folders: 'override', theme: EXTENSION_KEY }, ICON_THEME_ID] });
      const theme = readTheme();

      assert.ok(theme.fileExtensions?.py?.startsWith('layer-'), theme.fileExtensions?.py);
      assert.ok(theme.fileNames?.['package.json']?.startsWith('layer-'));
      assert.ok(theme.file?.startsWith('layer-'));
      assert.ok(theme.folderNames?.src?.startsWith('layer-'));
      // a name only this theme knows keeps its icon
      assert.equal(theme.fileExtensions?.ts, own.fileExtensions?.ts);
      assert.ok(theme.layerThemes?.includes(`test.${EXTENSION_KEY}@`), theme.layerThemes);
    });

    it('gives a name pinned to this theme its own icon back, over an override layer', async () => {
      const own = await ownTheme();
      const extension = Object.keys(own.light?.fileExtensions ?? {}).find((key) => !key.includes('.'));
      assert.ok(extension, 'no light variant in this theme');
      installTheme('material-icon-theme', {
        ...fallbackTheme,
        file: 'fb-file',
        fileExtensions: { ...fallbackTheme.fileExtensions, [extension]: 'fb-python' },
        folder: 'fb-folder',
      });
      await applySettings({
        iconThemeByName: {
          [`*.${extension}`]: ICON_THEME_ID,
          'package.json': ICON_THEME_ID,
          'src/': ICON_THEME_ID,
          'zz-unknown': ICON_THEME_ID,
        },
        iconThemeLayers: [{ files: 'override', folders: 'override', theme: 'material-icon-theme' }],
      });
      const theme = readTheme();

      // the layer wins for the other names
      assert.ok(theme.fileExtensions?.py?.startsWith('layer-'), theme.fileExtensions?.py);
      assert.ok(theme.file?.startsWith('layer-'));
      // the pinned ones are this theme again, with its light variant
      assert.equal(theme.fileExtensions?.[extension], own.fileExtensions?.[extension]);
      assert.equal(theme.light?.fileExtensions?.[extension], own.light?.fileExtensions?.[extension]);
      assert.equal(theme.fileNames?.['package.json'], own.fileNames?.['package.json']);
      assert.equal(theme.folderNames?.src, own.folderNames?.src);
      assert.equal(theme.folderNamesExpanded?.src, own.folderNamesExpanded?.src);
      // a name this theme does not know gets its default icon, not the one of the layer
      assert.equal(theme.fileNames?.['zz-unknown'], own.file);
    });

    it('gives the folder icons of an override layer, its default ones too', async () => {
      installTheme('material-icon-theme', { ...fallbackTheme, folder: 'fb-folder', folderExpanded: 'fb-folder-open' });
      await applySettings({ iconThemeLayers: [{ files: 'off', folders: 'override', theme: 'material-icon-theme' }] });
      const theme = readTheme();

      assert.ok(theme.folderNames?.src?.startsWith('layer-'));
      assert.ok(theme.folderNamesExpanded?.src?.startsWith('layer-'));
      assert.notEqual(theme.folderNamesExpanded?.src, theme.folderNames?.src);
      assert.equal(theme.folder, theme.folderNames?.src);
      assert.equal(theme.folderExpanded, theme.folderNamesExpanded?.src);
      // files off
      assert.equal(theme.fileNames?.['zz-unknown'], undefined);
    });

    it('removes the light variant of this theme for a name an override layer gives its icon to', async () => {
      const own = await ownTheme();
      const extension = Object.keys(own.light?.fileExtensions ?? {}).find((key) => !key.includes('.'));
      assert.ok(extension, 'no light variant in this theme');
      installTheme('material-icon-theme', { ...fallbackTheme, fileExtensions: { [extension]: 'fb-python' } });
      await applySettings({ iconThemeLayers: [{ files: 'override', theme: 'material-icon-theme' }] });
      const theme = readTheme();

      assert.ok(theme.fileExtensions?.[extension]?.startsWith('layer-'));
      assert.equal(theme.light?.fileExtensions?.[extension], undefined);
    });

    it('replaces the icon of a name of this theme in any case, with an override layer and iconThemeByName', async () => {
      installTheme('material-icon-theme', {
        ...fallbackTheme,
        folderNames: { 'meta-inf': 'fb-folder' },
        folderNamesExpanded: { 'meta-inf': 'fb-folder-open' },
        languageIds: { testOutput: 'fb-lang' },
      });
      installTheme('second', { ...fallbackTheme, folderNames: { '.meta-inf': 'fb-folder' }, folderNamesExpanded: {} }, '#222222');
      await applySettings({
        iconThemeByName: { '.Meta-Inf/': 'second' },
        iconThemeLayers: [{ files: 'override', folders: 'override', theme: 'material-icon-theme' }],
      });
      const theme = readTheme();

      assert.deepEqual(caseClashes(theme), []);
      // the key of this theme, with the icons of the layer
      assert.ok(theme.folderNames?.['META-INF']?.startsWith('layer-'), theme.folderNames?.['META-INF']);
      assert.ok(theme.folderNamesExpanded?.['META-INF']?.startsWith('layer-'), theme.folderNamesExpanded?.['META-INF']);
      assert.notEqual(theme.folderNamesExpanded?.['META-INF'], theme.folderNames?.['META-INF']);
      assert.equal(theme.folderNames?.['meta-inf'], undefined);
      assert.equal(colorOf(theme, theme.folderNames?.['.META-INF']), '#222222');
      assert.equal(colorOf(theme, theme.folderNamesExpanded?.['.META-INF']), '#222222');
      assert.equal(theme.folderNames?.['.meta-inf'], undefined);
      // the language id of this theme, in its case
      assert.ok(theme.languageIds?.testOutput?.startsWith('layer-'), theme.languageIds?.testOutput);
      assert.equal(theme.languageIds?.testoutput, undefined);
    });

    it('keeps the user associations over an override layer, and the first listed override wins', async () => {
      installTheme('first', fallbackTheme, '#111111');
      installTheme('second', fallbackTheme, '#222222');
      await applySettings({
        filesAssociations: { '*.py': 'json' },
        iconThemeLayers: [{ files: 'override', theme: 'first' }, { files: 'override', theme: 'second' }],
      });
      const theme = readTheme();

      assert.ok(!theme.fileExtensions?.py?.startsWith('layer-'), theme.fileExtensions?.py);
      assert.equal(colorOf(theme, theme.fileNames?.['package.json']), '#111111');
      assert.equal(colorOf(theme, theme.fileNames?.['zz-unknown']), '#111111');
    });

    it('gives a name the icon of the theme of iconThemeByName, over every layer', async () => {
      installTheme('first', { ...fallbackTheme, file: 'fb-python', folderNames: { src: 'fb-folder' }, folderNamesExpanded: {} }, '#111111');
      installTheme('second', fallbackTheme, '#222222');
      await applySettings({
        iconThemeByName: {
          '*.ts': 'first',
          'nothing.here': 'first',
          'package.json': 'first',
          'src/': 'first',
          'zz-unknown': 'first',
        },
        iconThemeLayers: [{ files: 'override', theme: 'second' }],
      });
      const theme = readTheme();

      assert.equal(colorOf(theme, theme.fileNames?.['zz-unknown']), '#111111');
      assert.equal(colorOf(theme, theme.fileNames?.['package.json']), '#111111');
      // no icon for the name in that theme: its default file icon
      assert.equal(colorOf(theme, theme.fileExtensions?.ts), '#111111');
      assert.equal(theme.fileExtensions?.ts, theme.fileNames?.['nothing.here']);
      assert.equal(colorOf(theme, theme.folderNames?.src), '#111111');
      // the expanded folder falls back to the closed one
      assert.equal(theme.folderNamesExpanded?.src, theme.folderNames?.src);
    });

    it('regenerates the theme when a layer theme changes', async () => {
      installFallbackTheme();
      await configChangeDetector.listenForChanges();
      assert.equal(readTheme().fileNames?.['zz-later'], undefined);

      writeFileAtomic(fallbackJson, JSON.stringify({ ...fallbackTheme, fileNames: { ...fallbackTheme.fileNames, 'zz-later': 'fb-file' } }));
      const later = new Date(statSync(fallbackJson).mtimeMs + 10_000);
      utimesSync(fallbackJson, later, later);
      await configChangeDetector.listenForChanges();

      assert.ok(readTheme().fileNames?.['zz-later']);
    });

    it('gives the svg files of a usesCurrentColor theme the text color of the dark and of the light themes', async () => {
      // like the built-in VS Code Modern theme: no light variants, every svg drawn with the color of the text
      installTheme('vscode-modern-icons', { ...fallbackTheme, usesCurrentColor: true }, 'currentColor');
      await applySettings({ iconThemeLayers: ['vscode-modern-icons'] });
      let theme = readTheme();

      assert.equal(colorOf(theme, theme.fileExtensions?.zzq), '#cccccc');
      assert.equal(colorOf(theme, theme.light?.fileExtensions?.zzq), '#3b3b3b', 'a light variant made from the base icon');
      assert.equal(colorOf(theme, theme.light?.fileNames?.['zz-unknown']), '#3b3b3b', 'the light variant of the theme, toned');
      assert.equal(theme.highContrast?.fileExtensions?.zzq, undefined, 'high contrast themes take the base icon');

      // the filters of this theme apply on top
      await applySettings({ opacity: 0.5 });
      theme = readTheme();
      const icon = readIcon(theme, theme.fileExtensions?.zzq ?? '');
      assert.match(icon, /opacity="0.5"/);
      assert.equal(colorOf(theme, theme.fileExtensions?.zzq), '#cccccc');
      assert.ok(!icon.includes('currentColor'));
    });

    describe('font icon themes (Seti)', () => {
      /** Like the built-in vs-seti theme: glyphs of one font, a light variant, no folder icons */
      const setiTheme = {
        file: '_default',
        fileExtensions: { zzq: '_zz' },
        fileNames: { 'zz-named': '_named' },
        fonts: [{ id: 'seti', size: '150%', src: [{ format: 'woff', path: './seti.woff' }], style: 'normal', weight: 'normal' }],
        iconDefinitions: {
          _default: { fontCharacter: String.raw`\E023`, fontColor: '#d4d7d6' },
          _named: { fontCharacter: String.raw`\E002`, fontColor: '#ff0000', fontSize: '120%' },
          _no_font: { fontCharacter: String.raw`\E004`, fontId: 'missing' },
          _zz: { fontCharacter: String.raw`\E001`, fontColor: '#519aba' },
          _zz_light: { fontCharacter: String.raw`\E001`, fontColor: '#498ba7' },
        },
        light: { fileExtensions: { zzq: '_zz_light' } },
      };
      let fontPath: string;

      const installSeti = (json: object = setiTheme, font = 'woff font v1') => {
        const themePath = mkdtempSync(join(tmpdir(), 'afi-seti-'));
        themePaths.push(themePath);
        const jsonPath = join(themePath, 'icons', 'vs-seti-icon-theme.json');
        fontPath = join(themePath, 'icons', 'seti.woff');
        writeFileAtomic(fontPath, font);
        writeFileAtomic(jsonPath, JSON.stringify(json));
        testState.extensions.push({
          extensionPath: themePath,
          id: 'vscode.theme-seti',
          packageJSON: { contributes: { iconThemes: [{ id: 'vs-seti', path: './icons/vs-seti-icon-theme.json' }] }, version: '10.0.0' },
        });
      };

      /** The copy of the font of a glyph definition, as the theme json gives it */
      const fontOf = (theme: IconConfiguration, definition: string | undefined) => {
        const fontId = theme.iconDefinitions?.[definition ?? '']?.fontId;
        return theme.fonts?.find((font) => font.id === fontId);
      };

      it('gives the names this theme does not know a glyph of a fill layer, with its font copied', async () => {
        installSeti();
        await applySettings({ iconThemeLayers: ['vs-seti'] });
        const theme = readTheme();

        const definition = theme.iconDefinitions?.[theme.fileExtensions?.zzq ?? ''];
        assert.deepEqual(definition, { fontCharacter: String.raw`\E001`, fontColor: '#519aba', fontId: 'layer-vs-seti-seti', fontSize: '150%' });
        assert.equal(theme.iconDefinitions?.[theme.fileNames?.['zz-named'] ?? '']?.fontSize, '120%');
        assert.equal(theme.iconDefinitions?.[theme.light?.fileExtensions?.zzq ?? '']?.fontColor, '#498ba7');

        const font = fontOf(theme, theme.fileExtensions?.zzq);
        assert.equal(theme.fonts?.length, 1);
        assert.equal(font?.src.length, 1);
        assert.equal(font?.src[0].format, 'woff');
        assert.equal(readFileSync(join(testState.extensionPath, 'dist', font?.src[0].path ?? ''), 'utf8'), 'woff font v1');
        // the svg icons of this theme are kept
        assert.ok(theme.iconDefinitions?.[theme.fileExtensions?.ts ?? '']?.iconPath);
        assert.ok(theme.iconDefinitions?.[theme.file ?? '']?.iconPath);
      });

      it('skips the glyphs of a font the theme does not have, and the fonts whose file is missing', async () => {
        installSeti({ ...setiTheme, fileNames: { 'zz-no-font': '_no_font' } });
        rmSync(fontPath);
        await applySettings({ iconThemeLayers: ['vs-seti'] });
        const theme = readTheme();

        assert.equal(theme.fileNames?.['zz-no-font'], undefined);
        assert.equal(theme.fileExtensions?.zzq, undefined);
        assert.equal(theme.fonts, undefined);
      });

      it('skips a font outside the folder of the extension of the theme, and its glyphs', async () => {
        const outside = mkdtempSync(join(tmpdir(), 'afi-outside-'));
        themePaths.push(outside);
        writeFileAtomic(join(outside, 'secret.woff'), 'secret font');
        const src = [{ format: 'woff', path: `../../${basename(outside)}/secret.woff` }];
        installSeti({ ...setiTheme, fonts: [{ ...setiTheme.fonts[0], src }] });
        await applySettings({ iconThemeLayers: ['vs-seti'] });
        const theme = readTheme();

        assert.equal(theme.fileExtensions?.zzq, undefined);
        assert.equal(theme.fileNames?.['zz-named'], undefined);
        assert.equal(theme.fonts, undefined);
        const layers = join(testState.extensionPath, 'dist', 'layers');
        const files = existsSync(layers) ? readdirSync(layers, { withFileTypes: true }).filter((entry) => entry.isFile()) : [];
        for (const file of files) {
          assert.notEqual(readFileSync(join(layers, file.name), 'utf8'), 'secret font', file.name);
        }
      });

      it('gives the default glyph of an override layer, and the color filters to the glyphs', async () => {
        installSeti();
        await applySettings({ iconThemeLayers: [{ files: 'override', theme: 'vs-seti' }], saturation: 0 });
        const theme = readTheme();

        assert.equal(theme.iconDefinitions?.[theme.file ?? '']?.fontCharacter, String.raw`\E023`);
        const color = theme.iconDefinitions?.[theme.fileExtensions?.zzq ?? '']?.fontColor ?? '';
        assert.match(color, /^#([\da-f]{2})\1\1$/, color);

        await applySettings({ monochrome: true, monochromeColor: '#ff0000', saturation: 1 });
        const red = readTheme().iconDefinitions?.[readTheme().fileNames?.['zz-named'] ?? '']?.fontColor;
        assert.equal(red, '#ff0000');
      });

      it('renames the copy of the font when it changes, and removes the fonts when the layers are emptied', async () => {
        installSeti();
        await applySettings({ iconThemeLayers: ['vs-seti'] });
        const before = fontOf(readTheme(), readTheme().fileExtensions?.zzq)?.src[0].path;

        writeFileAtomic(fontPath, 'woff font v2');
        const jsonPath = join(dirname(fontPath), 'vs-seti-icon-theme.json');
        const later = new Date(statSync(jsonPath).mtimeMs + 10_000);
        utimesSync(jsonPath, later, later);
        await configChangeDetector.listenForChanges();
        const after = fontOf(readTheme(), readTheme().fileExtensions?.zzq)?.src[0].path;
        assert.ok(after && after !== before, `${before} -> ${after}`);
        assert.equal(readdirSync(join(testState.extensionPath, 'dist', 'layers')).length, 1);

        await applySettings({ iconThemeLayers: [] });
        assert.equal(readTheme().fonts, undefined);
        assert.deepEqual(readdirSync(join(testState.extensionPath, 'dist', 'layers')), []);
      });
    });
  });
});

describe('writeFileAtomic', () => {
  it('writes the content without leaving temporary files', () => {
    const directory = mkdtempSync(join(tmpdir(), 'afi-write-'));
    try {
      writeFileAtomic(join(directory, 'nested', 'theme.json'), '{"a":1}');
      writeFileAtomic(join(directory, 'nested', 'theme.json'), '{"a":2}');

      assert.equal(readFileSync(join(directory, 'nested', 'theme.json'), 'utf8'), '{"a":2}');
      assert.deepEqual(readdirSync(join(directory, 'nested')), ['theme.json']);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});

describe('ConfigService.setConfigValue (#73)', () => {
  afterEach(() => {
    workspace.workspaceFolders = undefined;
  });

  it('writes to the user settings when no folder is opened', () => {
    configService.folderColor = '#ff0000';

    assert.equal(testState.lastTarget, ConfigurationTarget.Global);
  });

  it('writes to the workspace settings when a folder is opened', () => {
    workspace.workspaceFolders = [{}];
    configService.folderColor = '#ff0000';

    assert.equal(testState.lastTarget, ConfigurationTarget.Workspace);
  });
});
