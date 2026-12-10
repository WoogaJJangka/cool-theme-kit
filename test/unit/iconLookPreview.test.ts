import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { FolderTheme, IconStyle } from 'src/@types/config';
import { drawNames, normalizeIconDraft } from 'src/panels/iconLookPreview';

const root = join(__dirname, '..', '..');
const options = {
  extensionPath: root,
  languages: { extensions: {}, fileNames: {} },
  light: false,
  paths: { dist: join(root, 'dist'), iconGenerator: join(root, 'iconGenerator') },
};
const svg = (uri: string | null | undefined) => Buffer.from((uri ?? '').replace('data:image/svg+xml;base64,', ''), 'base64').toString('utf8');

describe('the preview of the page of the file icons', () => {
  describe('a draft of the page', () => {
    it('keeps the settings with a valid value', () => {
      assert.deepEqual(
        normalizeIconDraft({
          folderColor: '#ABC',
          folderTheme: 'classic',
          iconStyle: 'tile',
          monochrome: true,
          monochromeColor: '#00FF00',
          opacity: 0.333,
          roleMarks: false,
          saturation: 0,
        }),
        { folderColor: '#abc', folderTheme: 'classic', iconStyle: 'tile', monochrome: true, monochromeColor: '#00ff00', opacity: 0.33, roleMarks: false, saturation: 0 },
      );
    });

    it('leaves out the others, and the settings that are not on the page', () => {
      assert.deepEqual(
        normalizeIconDraft({
          activeIconPacks: ['react'],
          folderColor: 'red',
          folderTheme: 'blue',
          iconStyle: 'neon',
          monochrome: 'yes',
          monochromeColor: '#12345',
          opacity: 1.5,
          roleMarks: 1,
          saturation: Number.NaN,
        }),
        {},
      );
      for (const value of [null, undefined, 'glass', 3, []]) assert.deepEqual(normalizeIconDraft(value), {});
    });
  });

  describe('the icons of the names', function () {
    this.timeout(20_000);

    it('draws each name as the theme of the settings would, without writing a file', async () => {
      const glass = await drawNames({}, ['main.py', 'src/', 'no-such-name.zzz-unknown'], options);
      const flat = await drawNames({ iconStyle: IconStyle.Flat, opacity: 0.5, roleMarks: false }, ['main.py'], options);

      assert.match(svg(glass.get('main.py')), /<svg/);
      assert.match(svg(glass.get('src/')), /<svg/);
      // a name no rule knows gets the default file icon
      assert.match(svg(glass.get('no-such-name.zzz-unknown')), /<svg/);
      assert.notEqual(svg(flat.get('main.py')), svg(glass.get('main.py')));
      assert.match(svg(flat.get('main.py')), /opacity/);
    });

    it('gives nothing for a name without an icon', async () => {
      const hidden = await drawNames({ folderTheme: FolderTheme.None }, ['src/'], options);
      assert.equal(hidden.get('src/'), null);
    });
  });
});
