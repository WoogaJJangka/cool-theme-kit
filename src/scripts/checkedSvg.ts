/**
 * The check of an SVG a build script downloads and writes into the repository (`bun run sync:glyphs`: the New UI file
 * type icons of JetBrains/intellij-community, which become `assets/icons/glass/files` and are shipped).
 *
 * The commit is pinned, but what is at that commit is still data from the network: it is written only when all of it
 * is the small static subset of SVG those icons are drawn with. The whole text must be comments, white space and tags
 * of the elements and attributes listed here, so nothing else has a place to be: no `<script>`, `<style>`, `<image>`,
 * `<use>` or `<foreignObject>`, no `href`, `style` or `on…` attribute, no text, CDATA, entity, DOCTYPE or processing
 * instruction, and no `url()` but a reference to an id of the same file.
 * An icon that needs more fails the script: read the icon, then add what it needs to the lists.
 */
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** The New UI icons are under 5 KB: more than this is not an icon of 16 pixels */
const MAX_SVG_BYTES = 32 * 1024;

/** Shapes, groups and clipping: what draws, nothing that loads, runs or shows a text */
const SVG_ELEMENTS = new Set(['circle', 'clipPath', 'defs', 'ellipse', 'g', 'line', 'path', 'polygon', 'polyline', 'rect', 'svg']);

/** Geometry and paint; `color-fill-key` is a name the IDE reads to recolor an icon (jsonSchema), nothing to a browser */
const SVG_ATTRIBUTES = new Set([
  'clip-path', 'clip-rule', 'color-fill-key', 'cx', 'cy', 'd', 'fill', 'fill-opacity', 'fill-rule', 'height', 'id', 'opacity', 'points', 'r', 'rx', 'ry',
  'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width',
  'transform', 'viewBox', 'width', 'x', 'x1', 'x2', 'xmlns', 'y', 'y1', 'y2',
]);

/** The only `url()` an attribute may hold: an element of the same file */
const LOCAL_REFERENCE = /^url\(#[\w-]+\)$/;

// Sticky: each reads one piece of the text at the place the reader is. The white space is the white space of XML
// (`\s` has more: a no-break space or a byte order mark is a text to an XML parser)
const SPACE = /[\t\n\r ]*/y;
const OPENING = /<([A-Za-z]+)/y;
/** A value in double quotes, without the characters that could end the tag or start an entity or a CSS escape */
const ATTRIBUTE = /[\t\n\r ]+([A-Za-z][\w:-]*)="([^"<&\\]*)"/y;
const OPENING_END = /[\t\n\r ]*(\/?)>/y;
const CLOSING = /<\/([A-Za-z]+)[\t\n\r ]*>/y;

type Tag = { attributes: Map<string, string>; closes: boolean; name: string; opens: boolean };

/** The tags of the text, in order; throws on anything that is not a tag, a comment or white space */
const tagsOf = (svg: string): Tag[] => {
  const tags: Tag[] = [];
  let at = 0;
  const read = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = at;
    const match = pattern.exec(svg);
    if (match) at = pattern.lastIndex;
    return match;
  };

  const comment = () => {
    const end = svg.indexOf('-->', at + 4);
    const text = end === -1 ? '--' : svg.slice(at + 4, end);
    // where an XML parser and an HTML parser end a comment differently (`<!-->`, `<!--->`, `--!>`, `--->`), one of
    // them reads what follows as markup: XML has no `--` inside a comment, and these icons have no such comment
    if (text.includes('--') || text.startsWith('>') || text.startsWith('->') || text.endsWith('-')) throw new Error('a comment that could end somewhere else');
    at = end + 3;
  };

  const opening = (name: string): Tag => {
    const attributes = new Map<string, string>();
    for (let attribute = read(ATTRIBUTE); attribute; attribute = read(ATTRIBUTE)) {
      if (attributes.has(attribute[1])) throw new Error(`<${name}> has the attribute ${attribute[1]} twice`);
      attributes.set(attribute[1], attribute[2]);
    }
    const end = read(OPENING_END);
    if (!end) throw new Error(`<${name}> is not a tag of attributes in double quotes`);
    return { attributes, closes: end[1] === '/', name, opens: true };
  };

  for (read(SPACE); at < svg.length; read(SPACE)) {
    if (svg.startsWith('<!--', at)) {
      comment();
      continue;
    }
    const closing = read(CLOSING);
    if (closing) {
      tags.push({ attributes: new Map(), closes: true, name: closing[1], opens: false });
      continue;
    }
    const name = read(OPENING)?.[1];
    if (!name) throw new Error('something that is not an element or a comment (a text, CDATA, a DOCTYPE, a processing instruction)');
    tags.push(opening(name));
  }
  return tags;
};

const checkAttributes = ({ attributes, name }: Tag) => {
  for (const [attribute, value] of attributes) {
    if (!SVG_ATTRIBUTES.has(attribute)) throw new Error(`<${name}> has the attribute ${attribute}, which is not in the list`);
    if (attribute === 'xmlns' && value !== SVG_NAMESPACE) throw new Error(`<${name}> is in another namespace`);
    if (/url\(/i.test(value) && !LOCAL_REFERENCE.test(value)) throw new Error(`${attribute} of <${name}> refers to something outside the file`);
  }
};

/** One closed `<svg>` of the SVG namespace, made of the listed elements and attributes */
const checkTags = (tags: Tag[]) => {
  const root = tags.at(0);
  if (!root?.opens || root.name !== 'svg' || root.attributes.get('xmlns') !== SVG_NAMESPACE) throw new Error('it does not start with an <svg> of the SVG namespace');

  const open: string[] = [];
  for (const tag of tags) {
    if (open.length === 0 && tag !== root) throw new Error('there is something after its <svg>');
    if (!SVG_ELEMENTS.has(tag.name)) throw new Error(`the element <${tag.name}> is not in the list`);
    if (tag.opens) {
      checkAttributes(tag);
      open.push(tag.name);
    }
    if (tag.closes && open.pop() !== tag.name) throw new Error(`</${tag.name}> closes another element`);
  }
  if (open.length > 0) throw new Error(`<${open.at(-1)}> is not closed`);
};

/**
 * A downloaded SVG that is safe to write: the same text, when it is one `<svg>` element of the SVG namespace made of
 * the listed elements and attributes only.
 * @param svg the downloaded text
 * @param file its name, for the message
 * @throws when it is anything else; the message names the element or attribute, never a value
 */
export const checkedSvg = (svg: unknown, file: string): string => {
  const refuse = (reason: string) => new Error(`${file}: not written, ${reason}`);
  if (typeof svg !== 'string') throw refuse('it is not a text');
  if (Buffer.byteLength(svg) > MAX_SVG_BYTES) throw refuse(`it is larger than ${MAX_SVG_BYTES} bytes`);
  try {
    checkTags(tagsOf(svg));
  } catch (error) {
    throw refuse((error as Error).message);
  }
  return svg;
};
