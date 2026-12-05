/**
 * Takes out everything that could make the rasterizer reach outside the SVG source: external `href`s, which name a
 * file or a URL, and `<foreignObject>`, which carries HTML. A reply cannot read the disk or the network through a
 * Figure.
 */

const FOREIGN_OBJECT =
  /<foreignObject\b[^>]*\/>|<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject\s*>/gi;
const EXTERNAL_HREF = /(\s(?:xlink:)?href\s*=\s*)(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi;

export function sanitizeSvg(source: string): string {
  return source.replace(FOREIGN_OBJECT, "").replace(EXTERNAL_HREF, "");
}
