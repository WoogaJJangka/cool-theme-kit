const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Where the root element of an svg file starts: after the XML declaration, the doctype and the comments before it */
const rootStart = (svg: string): number => {
  let position = 0;
  for (;;) {
    while (position < svg.length && svg.charCodeAt(position) <= 0x20) position++;
    let close: string;
    if (svg.startsWith('<!--', position)) close = '-->';
    else if (svg.startsWith('<?', position)) close = '?>';
    else if (svg.startsWith('<!', position)) close = '>';
    else return position;

    const end = svg.indexOf(close, position);
    if (end === -1) return -1;
    position = end + close.length;
  }
};

/**
 * An svg file whose root has no `xmlns` is not an image: VS Code (a browser) shows nothing for it, while the IDE of the
 * plugin draws it (`encore.svg` of the plugin had none, so `encore.app` had no icon in the flat style, which writes the
 * icons as they are). The namespace is added to such a root; any other file is returned as it is.
 */
export const withSvgNamespace = (svg: string): string => {
  const start = rootStart(svg);
  if (start === -1 || !svg.startsWith('<svg', start)) return svg;

  const name = start + '<svg'.length;
  const end = svg.indexOf('>', name);
  // `<svg>` or `<svg …>`: not another element whose name starts the same
  if (end === -1 || (end !== name && svg.charCodeAt(name) > 0x20 && svg[name] !== '/')) return svg;
  if (/\sxmlns\s*=/.test(svg.slice(name, end))) return svg;

  return `${svg.slice(0, name)} xmlns="${SVG_NAMESPACE}"${svg.slice(name)}`;
};
