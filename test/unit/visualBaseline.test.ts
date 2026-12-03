import { strict as assert } from 'node:assert';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IconStyle } from 'src/@types/config';
import { withSvgNamespace } from 'src/helpers/svgNamespace';
import { compareCodeUnits } from 'src/helpers/utils';
import {
  compareBaselines,
  countChanges,
  emptyBaseline,
  iconNameOf,
  parseBaseline,
  serializeBaseline,
  VISUAL_GROUPS,
  VISUAL_VARIANTS,
} from 'src/scripts/icons/visualBaseline';

const root = join(__dirname, '..', '..');
const BASELINES = join(root, 'test', 'visual', 'baseline');

/**
 * `bun run check:visual` draws every icon of each style and compares it with these files (the CI runs it: it takes half
 * a minute). Here: the parts of it that need no renderer, and that the files in git are the ones it would write.
 */
describe('the baseline of the visual check', () => {
  it('names an icon without the hash of the settings its file was written for', () => {
    assert.equal(iconNameOf('go.svg'), 'go');
    assert.equal(iconNameOf('go~123456.svg'), 'go');
    assert.equal(iconNameOf('go~-123456.svg'), 'go');
    assert.equal(iconNameOf('folder-src_dark~42.svg'), 'folder-src_dark');
    assert.equal(iconNameOf('role-main-python~-7.svg'), 'role-main-python');
    // not a hash: part of the name
    assert.equal(iconNameOf('a~b.svg'), 'a~b');
    assert.equal(iconNameOf('~1.svg'), '~1');
  });

  it('finds the icons that look different, the new ones and the ones that are gone, in each folder', () => {
    const expected = { ...emptyBaseline(), files: { a: '1', b: '2', c: '3' }, folders: { src: '9' } };
    const actual = { ...emptyBaseline(), files: { a: '1', b: 'x', d: '4' }, foldersOpen: { src: '8' } };

    const changes = compareBaselines(expected, actual);

    assert.deepEqual(changes, {
      files: { added: ['d'], changed: ['b'], removed: ['c'] },
      folders: { added: [], changed: [], removed: ['src'] },
      foldersOpen: { added: ['src'], changed: [], removed: [] },
    });
    assert.equal(countChanges(changes), 5);
    assert.equal(countChanges(compareBaselines(expected, expected)), 0);
  });

  it('writes one icon a line, sorted, and reads it back', () => {
    const baseline = { ...emptyBaseline(), files: { b: '2', B: '3', a: '1' }, folders: { src: '9' } };

    const text = serializeBaseline(baseline);

    assert.equal(text, '{\n  "files": {\n    "B": "3",\n    "a": "1",\n    "b": "2"\n  },\n  "folders": {\n    "src": "9"\n  },\n  "foldersOpen": {}\n}\n');
    assert.deepEqual(parseBaseline(text), baseline);
    assert.deepEqual(parseBaseline('{"files": {"a": "1", "b": 2}, "other": {"x": "1"}}'), { ...emptyBaseline(), files: { a: '1' } });
    assert.deepEqual(parseBaseline('null'), emptyBaseline());
  });

  it('checks the icons as they are shipped, then every other icon style', () => {
    assert.deepEqual(VISUAL_VARIANTS[0], { id: 'glass', settings: {} });
    assert.deepEqual(
      VISUAL_VARIANTS.map((variant) => variant.settings.iconStyle ?? IconStyle.Glass).sort(compareCodeUnits),
      Object.values(IconStyle).sort(compareCodeUnits),
    );
  });

  it('has a baseline file for each style and no other, written as the check writes them', () => {
    assert.deepEqual(readdirSync(BASELINES).sort(compareCodeUnits), VISUAL_VARIANTS.map((variant) => `${variant.id}.json`).sort(compareCodeUnits));

    for (const variant of VISUAL_VARIANTS) {
      const text = readFileSync(join(BASELINES, `${variant.id}.json`), 'utf8').replaceAll('\r\n', '\n');
      const baseline = parseBaseline(text);
      assert.equal(serializeBaseline(baseline), text, `${variant.id}.json was edited by hand: bun run check:visual -- --update`);
      // the same icons in every style, each one drawn
      for (const group of VISUAL_GROUPS) {
        assert.deepEqual(Object.keys(baseline[group]), Object.keys(parseBaseline(readFileSync(join(BASELINES, 'glass.json'), 'utf8'))[group]), `${variant.id} ${group}`);
        for (const [name, hash] of Object.entries(baseline[group])) assert.match(hash, /^[\da-f]{12}$/, `${variant.id} ${group}/${name}`);
      }
    }
  });

  it('knows every bundled icon, and the icons the generator adds for the roles', () => {
    const glass = parseBaseline(readFileSync(join(BASELINES, 'glass.json'), 'utf8'));
    for (const group of VISUAL_GROUPS) {
      const bundled = [join(root, 'iconGenerator', 'assets', 'icons', group), join(root, 'assets', 'icons', group)]
        .filter((folder) => existsSync(folder))
        .flatMap((folder) => readdirSync(folder))
        .filter((file) => file.endsWith('.svg'))
        .map((file) => iconNameOf(file));
      const missing = bundled.filter((name) => glass[group][name] === undefined);
      assert.deepEqual(missing, [], `${group}: not in the baseline (bun run check:visual -- --update)`);
    }
    assert.ok(Object.keys(glass.files).some((name) => name.startsWith('role-')));
  });
});

/**
 * Found by the first run of the visual check: `encore.svg` of the plugin has no `xmlns`, and the flat style wrote it as
 * it is. Such a file is not an image for a browser: `encore.app` had no icon at all.
 */
describe('the namespace of an svg file', () => {
  const NAMESPACE = 'xmlns="http://www.w3.org/2000/svg"';

  it('is added to a root that has none', () => {
    assert.equal(withSvgNamespace('<svg viewBox="0 0 16 16"><path d="M0 0"/></svg>'), `<svg ${NAMESPACE} viewBox="0 0 16 16"><path d="M0 0"/></svg>`);
    assert.equal(withSvgNamespace('<svg><path d="M0 0"/></svg>'), `<svg ${NAMESPACE}><path d="M0 0"/></svg>`);
    assert.equal(withSvgNamespace('<svg\n  width="16">\n</svg>'), `<svg ${NAMESPACE}\n  width="16">\n</svg>`);
    // only the prefixes are declared
    assert.equal(
      withSvgNamespace('<svg xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/></svg>'),
      `<svg ${NAMESPACE} xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/></svg>`,
    );
  });

  it('finds the root after the declaration, the doctype and the comments, whatever they say', () => {
    const before = '<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n<!-- <svg xmlns="no"> -->\n';

    assert.equal(withSvgNamespace(`${before}<svg version="1.1"><g/></svg>`), `${before}<svg ${NAMESPACE} version="1.1"><g/></svg>`);
  });

  it('leaves a root with its namespace, and what is not an svg file, as they are', () => {
    for (const svg of [
      `<svg ${NAMESPACE} viewBox="0 0 16 16"/>`,
      '<svg\n\txmlns = "http://www.w3.org/2000/svg"><g/></svg>',
      `<!-- license -->\n<svg width="16" ${NAMESPACE}><svg x="1"/></svg>`,
      '<svgx><svg/></svgx>',
      '<html><svg/></html>',
      '<!-- never closed <svg>',
      '<svg',
      '',
    ]) {
      assert.equal(withSvgNamespace(svg), svg);
    }
  });

  it('is on every bundled icon once the generator has read it', () => {
    // which icons have none is not checked (today `encore.svg`): the weekly update of the plugin must not fail here
    for (const folder of ['iconGenerator', '.'].flatMap((base) => VISUAL_GROUPS.map((group) => join(root, base, 'assets', 'icons', group)))) {
      if (!existsSync(folder)) continue;
      for (const file of readdirSync(folder).filter((item) => item.endsWith('.svg'))) {
        assert.match(withSvgNamespace(readFileSync(join(folder, file), 'utf8')), /<svg[^>]*\sxmlns\s*=/, file);
      }
    }
  });
});
