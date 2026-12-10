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

/**
 * The whole text, as one expression: white space, comments and tags, to the end (no flag: `$` is the end of the text).
 * Every class lists the characters it takes: there is no `.`, no `[^…]`, no `\S`. The alternatives, in order:
 * - a white space character of XML (`\s` has more: a no-break space or a byte order mark is a text to an XML parser)
 * - a comment of words and plain punctuation, with no `--`, `<`, `>` or `!` inside, so that an XML parser and an HTML
 *   parser end it at the same place (`<!-->`, `<!--->`, `--!>` and `--->` are where they differ)
 * - a closing tag
 * - an opening tag: a name, then attributes in double quotes whose values are numbers, names, `#colors`, `url(#id)` and
 *   the namespace, so without `"`, `'`, `<`, `>`, `&` (an entity), `\` (a CSS escape), `;`, `=`, `!` or `@`
 *
 * It is also what tells the code scanning that the text was checked: CodeQL takes a value that passed
 * `expression.test(value)` as checked when the expression is anchored at both ends and has no wildcard (`.`, `[^…]`,
 * `\W`…). That is why it is one expression and why the classes are lists (docs/MAINTENANCE.md, section 4).
 */
const SVG_TEXT =
  /^(?:[\t\n\r ]|<!--(?:[\w\t\n\r ,./:`]|-[\w\t\n\r ,./:`])*-->|<\/[A-Za-z]+[\t\n\r ]*>|<[A-Za-z]+(?:[\t\n\r ]+[A-Za-z][\w:-]*="[\w\t\n\r #%(),./:+-]*")*[\t\n\r ]*\/?>)*$/;

const LETTER = /^[A-Za-z]$/;
const NAME_CHARACTER = /^[\w:-]$/;

type Tag = { attributes: Map<string, string>; closes: boolean; name: string; opens: boolean };

/**
 * The attributes of a tag that passed {@link SVG_TEXT}: every `=` there is `name="value"`, and a value has no `=` or `"`.
 * Read with a loop: an expression that takes a name and then the sign backtracks over a long run of letters (S8786).
 */
const attributesOf = (name: string, inside: string): Map<string, string> => {
  const attributes = new Map<string, string>();
  let sign = inside.indexOf('=');
  while (sign !== -1) {
    let start = sign;
    while (start > 0 && NAME_CHARACTER.test(inside[start - 1])) start--;
    const attribute = inside.slice(start, sign);
    const end = inside.indexOf('"', sign + 2);
    if (attributes.has(attribute)) throw new Error(`<${name}> has the attribute ${attribute} twice`);
    attributes.set(attribute, inside.slice(sign + 2, end));
    sign = inside.indexOf('=', end + 1);
  }
  return attributes;
};

/**
 * The tags of a text that passed {@link SVG_TEXT}, in order. There a `<` starts a tag or a comment, a comment has no
 * `<` or `>` inside, and a tag ends at the first `>`. Read with a loop for the same reason as {@link attributesOf}.
 */
const tagsOf = (svg: string): Tag[] => {
  const tags: Tag[] = [];
  for (let at = svg.indexOf('<'); at !== -1; at = svg.indexOf('<', at + 1)) {
    if (svg[at + 1] === '!') continue;
    const closing = svg[at + 1] === '/';
    const body = svg.slice(closing ? at + 2 : at + 1, svg.indexOf('>', at));
    let nameEnd = 0;
    while (nameEnd < body.length && LETTER.test(body[nameEnd])) nameEnd++;
    const name = body.slice(0, nameEnd);
    tags.push({ attributes: attributesOf(name, body.slice(nameEnd)), closes: closing || body.endsWith('/'), name, opens: !closing });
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
const checkedSvg = (svg: unknown, file: string): string => {
  const refuse = (reason: string) => new Error(`${file}: not written, ${reason}`);
  if (typeof svg !== 'string') throw refuse('it is not a text');
  if (Buffer.byteLength(svg) > MAX_SVG_BYTES) throw refuse(`it is larger than ${MAX_SVG_BYTES} bytes`);
  // from here on the text is one that passed the expression: this is the check the code scanning follows
  if (!SVG_TEXT.test(svg)) {
    throw refuse('it is more than white space, plain comments and tags with attributes in double quotes (a text, CDATA, an entity, a DOCTYPE, a character outside the lists)');
  }
  try {
    checkTags(tagsOf(svg));
  } catch (error) {
    throw refuse((error as Error).message);
  }
  return svg;
};

export { checkedSvg, SVG_TEXT };
