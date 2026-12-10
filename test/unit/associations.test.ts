import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { IconStyle } from 'src/@types/config';
import { associationKey, associationRows, associationValue, bundledIcons, drawIcons, withAssociation } from 'src/panels/associations';

const root = join(__dirname, '..', '..');
const paths = { dist: join(root, 'dist'), iconGenerator: join(root, 'iconGenerator') };
const icons = { files: ['markdown', 'python', 'typeScript'], folders: ['src', 'tests'] };
const svg = (uri: string | null | undefined) => Buffer.from((uri ?? '').replace('data:image/svg+xml;base64,', ''), 'base64').toString('utf8');

describe('the names given an icon of their own (the settings window)', () => {
  it('lists the bundled icons once each, without their dark variants', () => {
    const bundled = bundledIcons(paths.iconGenerator);
    assert.ok(bundled.files.includes('typeScript'));
    assert.ok(bundled.folders.includes('src'));
    assert.equal(bundled.files.some((name) => name.endsWith('_dark')), false);
    assert.equal(new Set(bundled.files.map((name) => name.toLowerCase())).size, bundled.files.length);
    // the icons of this fork too (assets/icons)
    assert.ok(bundled.folders.length > 300);
    assert.equal(bundledIcons(paths.iconGenerator), bundled);
  });

  it('takes a name without its spaces, and not an empty or a long one or one of several lines', () => {
    assert.equal(associationKey('  main.py '), 'main.py');
    for (const value of ['', '   ', 'a\nb', 'x'.repeat(501), 3, null]) assert.equal(associationKey(value), undefined);
  });

  it('takes a bundled icon in its real case, of the kind of the name, or an svg file from a known folder', () => {
    assert.equal(associationValue('files', 'TYPESCRIPT', icons), 'typeScript');
    assert.equal(associationValue('languages', ' python ', icons), 'python');
    assert.equal(associationValue('folders', 'Src', icons), 'src');
    assert.equal(associationValue('folders', 'python', icons), undefined);
    assert.equal(associationValue('files', 'C:/icons/logo.svg', icons), process.platform === 'win32' ? 'C:/icons/logo.svg' : undefined);
    assert.equal(associationValue('files', '~/icons/logo.svg', icons), '~/icons/logo.svg');
    for (const value of ['logo.svg', 'icons/logo.svg', '', 'nope', 7]) assert.equal(associationValue('files', value, icons), undefined, String(value));
  });

  it('replaces another spelling of a file or folder name, not of a language id', () => {
    assert.deepEqual(withAssociation('files', { 'Main.py': 'go', 'b.txt': 'markdown' }, 'main.py', 'python'), { 'b.txt': 'markdown', 'main.py': 'python' });
    assert.deepEqual(withAssociation('folders', { Data: 'src' }, 'data', undefined), {});
    assert.deepEqual(withAssociation('languages', { JSON: 'x' }, 'json', 'y'), { JSON: 'x', json: 'y' });
    assert.deepEqual(withAssociation('files', { 'a.txt': 'markdown' }, 'b.txt', 'markdown', 'a.txt'), { 'b.txt': 'markdown' });
    assert.deepEqual(withAssociation('files', undefined, 'a', 'python'), { a: 'python' });
  });

  it('tells the rows whose icon is not there, by name', () => {
    assert.deepEqual(associationRows('files', { b: 'PYTHON', a: 'pyton', c: 'C:/nowhere/x.svg', d: 3 as unknown as string }, icons), [
      { key: 'a', state: 'unknown', value: 'pyton' },
      { key: 'b', state: 'ok', value: 'PYTHON' },
      { key: 'c', state: 'missing', value: 'C:/nowhere/x.svg' },
    ]);
  });

  describe('drawn', function () {
    this.timeout(20_000);

    it('as the theme of the settings draws them, the dark variant on a dark theme', async () => {
      const requests = [
        { kind: 'files' as const, value: 'typescript' },
        { kind: 'folders' as const, value: 'src' },
        { kind: 'languages' as const, value: 'nope' },
        { kind: 'files' as const, value: 'C:/not/in/the/settings.svg' },
      ];
      const glass = await drawIcons({}, requests, { light: false, paths });
      const flat = await drawIcons({ iconStyle: IconStyle.Flat }, requests, { light: false, paths });
      assert.match(svg(glass['files:typescript']), /<svg/);
      assert.match(svg(glass['folders:src']), /<svg/);
      assert.equal(glass['languages:nope'], null);
      assert.equal(glass['files:C:/not/in/the/settings.svg'], null);
      assert.notEqual(svg(flat['files:typescript']), svg(glass['files:typescript']));
      assert.match(svg(glass['files:typescript']), /opacity="0\.75"/);
    });
  });
});
