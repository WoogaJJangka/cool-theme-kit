import * as assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkedSvg, SVG_TEXT } from 'src/scripts/checkedSvg';
import { toGlyph } from 'src/scripts/icons/jetbrainsGlyphs';

const repoRoot = join(__dirname, '..', '..');
const GLYPHS = join(repoRoot, 'assets', 'icons', 'glass', 'files');

/** A New UI file type icon as the repository of JetBrains has it: a comment, then shapes */
const ICON = [
  '<!-- Copyright 2000-2024 JetBrains s.r.o. and contributors. Use of this source code is governed by the Apache 2.0 license. -->',
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">',
  '<g clip-path="url(#clip0_9985_15318)">',
  '<path fill-rule="evenodd" clip-rule="evenodd" d="M11 1H7.9C7.5 1 7.1 1.2 6.9 1.4L3.4 4.9Z" fill="#CED0D6"/>',
  '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" stroke="#548AF7" stroke-linecap="round"/>',
  '<circle cx="8" cy="8" r="2" fill="#25324D" color-fill-key="Blue"/>',
  '</g>',
  '<defs>',
  '<clipPath id="clip0_9985_15318">',
  '<rect width="16" height="16" fill="white"></rect>',
  '</clipPath>',
  '</defs>',
  '</svg>',
  '',
].join('\n');

const svg = (inside: string, attributes = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"${attributes}>${inside}</svg>`;

describe('checkedSvg: an SVG a build script downloads is checked before it is written', () => {
  it('gives back the same text of a plain icon', () => {
    assert.equal(checkedSvg(ICON, 'icon.svg'), ICON);
    const windows = ICON.replaceAll('\n', '\r\n');
    assert.equal(checkedSvg(windows, 'icon.svg'), windows);
    assert.equal(checkedSvg(svg(''), 'icon.svg'), svg(''));
    assert.equal(checkedSvg('<svg xmlns="http://www.w3.org/2000/svg"/>', 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    assert.equal(checkedSvg(svg('<path d="M0 0"/>\n<!-- after -->'), 'icon.svg'), svg('<path d="M0 0"/>\n<!-- after -->'));
  });

  it('accepts every glyph of the repository, which are downloaded icons with other paints', () => {
    const files = readdirSync(GLYPHS).filter((file) => file.endsWith('.svg'));
    assert.ok(files.length > 50);
    for (const file of files) {
      const text = readFileSync(join(GLYPHS, file), 'utf8');
      assert.equal(checkedSvg(text, file), text, file);
    }
  });

  it('accepts what the glyph is made from: the check does not depend on the paints', () => {
    assert.equal(checkedSvg(toGlyph(ICON), 'icon.svg'), toGlyph(ICON));
  });

  const refused: Record<string, unknown> = {
    'not a text': 42,
    'no text at all': undefined,
    'an empty file': '',
    'only a comment': '<!-- nothing -->',
    'larger than an icon': svg(`<path d="${'M0 0'.repeat(9000)}"/>`),
    'a script': svg('<script>alert(1)</script>'),
    'an empty script': svg('<script/>'),
    'a script of another case': svg('<SCRIPT/>'),
    'a script with a prefix': svg('<svg:script/>'),
    'a style sheet': svg('<style>@import url(https://example.com/a.css);</style>'),
    'HTML inside': svg('<foreignObject><iframe src="https://example.com"/></foreignObject>'),
    'an image': svg('<image href="https://example.com/a.png"/>'),
    'a link': svg('<a href="https://example.com"><path d="M0 0"/></a>'),
    'a use of another file': svg('<use href="https://example.com/a.svg#b"/>'),
    'a use of an id': svg('<use href="#a"/>'),
    'an animation': svg('<set attributeName="href" to="https://example.com"/>'),
    'an event handler': svg('<path d="M0 0" onload="alert(1)"/>'),
    'an event handler on the root': svg('', ' onload="alert(1)"'),
    'a style attribute': svg('<path d="M0 0" style="fill:url(https://example.com/a.svg#b)"/>'),
    'an xlink reference': svg('<path d="M0 0" xlink:href="https://example.com"/>', ' xmlns:xlink="http://www.w3.org/1999/xlink"'),
    'a paint of another file': svg('<path d="M0 0" fill="url(https://example.com/a.svg#b)"/>'),
    'a clip of another file': svg('<g clip-path="url(//example.com/a.svg#b)"/>'),
    'a reference in capitals': svg('<path d="M0 0" fill="URL(https://example.com/a.svg#b)"/>'),
    'a reference after a paint': svg('<path d="M0 0" fill="#fff url(#a)"/>'),
    'a reference in quotes': svg(`<path d="M0 0" fill="url('#a')"/>`),
    'a CSS escape': svg(String.raw`<path d="M0 0" fill="u\72l(https://example.com/a.svg#b)"/>`),
    'an entity in a value': svg('<path d="M0 0" fill="&#x75;rl(https://example.com/a.svg#b)"/>'),
    'a text': svg('hello'),
    'a space that is not one of XML': svg(' '),
    'a byte order mark': `﻿${svg('')}`,
    'a text element': svg('<text x="0" y="8">a</text>'),
    'an entity': svg('&amp;'),
    'CDATA': svg('<![CDATA[<script/>]]>'),
    'a DOCTYPE': `<!DOCTYPE svg [<!ENTITY a SYSTEM "file:///etc/passwd">]>${svg('')}`,
    'an XML declaration': `<?xml version="1.0" encoding="UTF-8"?>${svg('')}`,
    'a processing instruction': svg('<?xml-stylesheet href="https://example.com/a.css"?>'),
    'no namespace': '<svg viewBox="0 0 16 16"><path d="M0 0"/></svg>',
    'another namespace': '<svg xmlns="http://www.w3.org/1999/xhtml"><path d="M0 0"/></svg>',
    'another namespace inside': svg('<g xmlns="http://www.w3.org/1999/xhtml"/>'),
    'a root that is not svg': '<g xmlns="http://www.w3.org/2000/svg"/>',
    'a second root': svg('') + svg(''),
    'a text after the root': `${svg('')}hello`,
    'an element that is not closed': '<svg xmlns="http://www.w3.org/2000/svg"><g>',
    'a root that is not closed': '<svg xmlns="http://www.w3.org/2000/svg">',
    'a closing tag of another element': svg('<g></path>'),
    'a closing tag without an element': `</svg>${svg('')}`,
    'single quotes': svg(`<path d='M0 0'/>`),
    'a value without quotes': svg('<path d=M0/>'),
    'an attribute without a value': svg('<path d="M0 0" hidden/>'),
    'an attribute twice': svg('<path d="M0 0" d="M1 1"/>'),
    'attributes without a space between': svg('<path d="M0 0"fill="none"/>'),
    'a comment that does not end': svg('<!-- <path d="M0 0"/>'),
    'a comment with two hyphens': svg('<!-- a -- b --><path d="M0 0"/>'),
    'a comment HTML ends at once': svg('<!--><script/>-->'),
    'a comment HTML ends after a hyphen': svg('<!---><script/>-->'),
    'a comment HTML ends at --!>': svg('<!-- a --!><script/>-->'),
    'a comment that ends with three hyphens': svg('<!-- a ---><path d="M0 0"/>'),
    'a comment with markup': svg('<!-- <path d="M0 0"/> -->'),
    'a comment with a character outside the list': svg('<!-- a! -->'),
    'a value with a character outside the list': svg('<path d="M0 0" fill="red;"/>'),
    'a value with a quote of the other kind': svg(`<path d="M0 0" id="a'b"/>`),
    'a value with a tag end': svg('<path d="M0 0" id="a>b"/>'),
    'a tag closed twice': svg('<path d="M0 0"//>'),
    'a closing tag with an attribute': svg('<g></g id="a">'),
  };

  for (const [name, text] of Object.entries(refused)) {
    it(`refuses ${name}`, () => {
      assert.throws(() => checkedSvg(text, 'icon.svg'), /^Error: icon\.svg: not written, /);
    });
  }

  it('accepts the values of an icon: numbers, names, colors, a transform, a reference to an id', () => {
    const values = svg('<g transform="translate(1.5,-2) rotate(45 8 8)" opacity="50%" clip-path="url(#a_1-b)"><path d="M1e+2 0L.5-3z" stroke="#FFF" stroke-dasharray="1, 2"/></g>');
    assert.equal(checkedSvg(values, 'icon.svg'), values);
    const comments = svg('<!----><!-- a - b, c: d/e_f `g` 1.0 -->\n<!---a-->');
    assert.equal(checkedSvg(comments, 'icon.svg'), comments);
  });

  // CodeQL (js/http-to-file-access) takes the text for checked because checkedSvg tests it against this expression.
  // It only does for an expression anchored at both ends, without a multiline flag and without a wildcard: with one
  // of these changes the alert on sync:glyphs comes back, and only on main (docs/MAINTENANCE.md, section 4)
  it('tests the whole text against one anchored expression that only lists characters', () => {
    const { flags, source } = SVG_TEXT;
    assert.equal(flags, '');
    assert.ok(source.startsWith('^(?:') && source.endsWith(')*$'), 'anchored at both ends');
    assert.doesNotMatch(source, /\[\^/, 'no class of everything but');
    assert.doesNotMatch(source, /\\[DSW]/, 'no escape of everything but');
    assert.ok(!source.replaceAll(/\[[^\]]*\]/g, '').includes('.'), 'no dot outside a class');
  });

  it('names the element or the attribute, not what the file says', () => {
    assert.throws(() => checkedSvg(svg('<script href="https://example.com/a.js"/>'), 'a.svg'), /^Error: a\.svg: not written, the element <script> is not in the list$/);
    assert.throws(() => checkedSvg(svg('<path onload="alert(1)"/>'), 'a.svg'), /^Error: a\.svg: not written, <path> has the attribute onload, which is not in the list$/);
    assert.throws(
      () => checkedSvg(svg('<path fill="url(https://example.com/a.svg#b)"/>'), 'a.svg'),
      /^Error: a\.svg: not written, fill of <path> refers to something outside the file$/,
    );
  });
});
