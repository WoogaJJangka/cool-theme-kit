import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { booleanValue, numberInRange, oneOf, recordValue, stringList, stringValue } from 'src/helpers/settingValues';
import { getDefaultConfig } from 'src/icons/configUtils';
import { configService } from 'src/services/ConfigService';

import { testState } from '../mocks/vscode';

import type { AtomConfig } from 'src/@types/config';

const root = join(__dirname, '..', '..');

/**
 * VS Code underlines a value of the wrong type in settings.json and still gives it to the extension. Each of these
 * stopped the generation of the theme, or reached the icons, before the settings were read through `settingValues`.
 */
describe('setting values typed by hand', () => {
  beforeEach(() => {
    testState.config = {};
  });

  afterEach(() => {
    testState.config = {};
  });

  describe('the helpers', () => {
    it('keep a value of the right type and fall back for any other', () => {
      assert.equal(booleanValue(false, true), false);
      assert.equal(booleanValue('true', false), false);
      assert.equal(stringValue('#fff', 'x'), '#fff');
      assert.equal(stringValue(12, 'x'), 'x');
      assert.equal(oneOf('tile', ['glass', 'tile'], 'glass'), 'tile');
      assert.equal(oneOf('neon', ['glass', 'tile'], 'glass'), 'glass');
      assert.equal(oneOf(3, ['glass', 'tile'], 'glass'), 'glass');
      assert.deepEqual(stringList(['a', 1, null, 'b'], ['x']), ['a', 'b']);
      assert.deepEqual(stringList('a', ['x']), ['x']);
      assert.deepEqual(stringList({ a: 1 }, ['x']), ['x']);
      assert.deepEqual(recordValue({ a: 'b' }), { a: 'b' });
      assert.equal(recordValue(['a']), undefined);
      assert.equal(recordValue('a'), undefined);
      assert.equal(recordValue(null), undefined);
    });

    it('bring a number back into its range, and take nothing else for a number', () => {
      assert.equal(numberInRange(0.5, 1, 0, 1), 0.5);
      assert.equal(numberInRange(-1, 1, 0, 1), 0);
      assert.equal(numberInRange(5, 1, 0, 1), 1);
      assert.equal(numberInRange('0.5', 1, 0, 1), 1);
      assert.equal(numberInRange(Number.NaN, 1, 0, 1), 1);
      assert.equal(numberInRange({}, 1, 0, 1), 1);
    });
  });

  describe('the settings', () => {
    it('reads a wrong type as not set, instead of failing', () => {
      testState.config = {
        activeIconPacks: 5,
        arrowTheme: 7,
        filesAssociations: ['a'],
        folderColor: 123,
        folderTheme: 3,
        foldersAssociations: 'x',
        hideFileIcons: 'true',
        iconStyle: 'neon',
        iconThemeByName: ['x'],
        languagesAssociations: 5,
        monochrome: 'yes',
        monochromeColor: 12,
        opacity: 'abc',
        roleMarks: 'x',
        saturation: [1],
      };
      const defaults = getDefaultConfig();

      const settings = configService.getIconSettings();
      assert.deepEqual(settings.activeIconPacks, defaults.activeIconPacks);
      assert.equal(settings.folderTheme, defaults.folderTheme);
      assert.equal(settings.folderColor, defaults.folderColor);
      assert.equal(settings.iconStyle, defaults.iconStyle);
      assert.equal(settings.hideFileIcons, false);
      assert.equal(settings.monochrome, false);
      assert.equal(settings.monochromeColor, defaults.monochromeColor);
      assert.equal(settings.opacity, 1);
      assert.equal(settings.saturation, 1);
      assert.equal(settings.roleMarks, defaults.roleMarks);
      assert.deepEqual(settings.filesAssociations, {});
      assert.deepEqual(settings.foldersAssociations, {});
      assert.deepEqual(settings.languagesAssociations, {});
      assert.deepEqual(settings.iconThemeByName, {});
      assert.equal(configService.arrowTheme, defaults.arrowTheme);
    });

    it('keeps the strings of a list of icon packs', () => {
      testState.config = { activeIconPacks: [1, null, 'angular', 'tests'] };

      assert.deepEqual(configService.activeIconPacks, ['angular', 'tests']);
    });

    it('keeps an opacity and a saturation between 0 and 1: -1 hid every icon', () => {
      testState.config = { opacity: -1, saturation: 5 };
      assert.equal(configService.opacity, 0);
      assert.equal(configService.saturation, 1);

      testState.config = { opacity: 0.4, saturation: 0 };
      assert.equal(configService.opacity, 0.4);
      assert.equal(configService.saturation, 0);
    });

    it('takes the values of package.json for the settings with a list of choices', () => {
      const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
        contributes: { configuration: Array<{ properties: Record<string, { enum?: string[] }> }> };
      };
      const properties = Object.assign({}, ...manifest.contributes.configuration.map((group) => group.properties)) as Record<string, { enum?: string[] }>;

      for (const key of ['arrowTheme', 'folderTheme', 'iconStyle'] as const) {
        const choices = properties[`a-file-icon-vscode.${key}`].enum ?? [];
        assert.ok(choices.length > 0, key);
        for (const choice of choices) {
          testState.config = { [key]: choice };
          assert.equal(configService[key], choice, `${key}: ${choice}`);
        }
      }
    });
  });

  describe('restoring the default settings', () => {
    it('gives every setting the default of the extension, the update notice too (off)', () => {
      testState.config = {
        accentColor: '#ff0000',
        accentTargets: ['folders'],
        activeIconPacks: ['vue'],
        arrowTheme: 'none',
        filesAssociations: { '*.foo': 'docker' },
        folderColor: '#123456',
        iconStyle: 'flat',
        iconThemeLayers: [],
        opacity: 0.3,
        roleMarks: false,
        showFontMessage: false,
        showUpdateMessage: true,
      };

      configService.resetConfig();

      const defaults = getDefaultConfig();
      for (const key of Object.keys(defaults) as Array<keyof AtomConfig>) {
        assert.deepEqual(configService[key], defaults[key], key);
      }
      assert.equal(configService.showUpdateMessage, false);
      assert.equal(configService.accentColor, undefined);
      assert.equal(configService.filesAssociations, undefined);
    });
  });
});

/**
 * The page of the theme mixer is a script without a build (media/themeMixer.js). Its field for the accent color read
 * `[dA-Fa-f]` for `[\dA-Fa-f]`: every color with a digit (#ff0000) was refused, only the likes of #abcdef went through.
 */
describe('the accent field of the theme mixer', () => {
  it('takes any #rrggbb color', () => {
    const page = readFileSync(join(root, 'media', 'themeMixer.js'), 'utf8');
    const source = /const HEX_COLOR = \/(.+)\/;/.exec(page)?.[1];
    assert.ok(source, 'HEX_COLOR not found in media/themeMixer.js');
    const pattern = new RegExp(source);

    for (const color of ['#ff0000', '#3574f0', '#57965c', '#000000', '#ABCDEF', '#abcdef']) assert.ok(pattern.test(color), color);
    for (const color of ['#fff', 'ff0000', '#ff00000', '#gg0000', 'red', '']) assert.ok(!pattern.test(color), color);
  });
});
