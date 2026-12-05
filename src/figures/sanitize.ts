/**
 * Takes out everything that could make the rasterizer reach outside the SVG source: external `href`s, which name a
 * file or a URL, and `<foreignObject>`, which carries HTML. An embedded `data:image/...` href is the picture itself,
 * so it stays: a self-contained SVG draws as written. A reply cannot read the disk or the network through a Figure.
 */

const FOREIGN_OBJECT =
  /<foreignObject\b[^>]*\/>|<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject\s*>/gi;
/** An href that is neither a fragment nor an embedded image: a file, a URL or another scheme. */
const EXTERNAL_HREF =
  /(\s(?:xlink:)?href\s*=\s*)(?:"(?!#|data:image\/)[^"]*"|'(?!#|data:image\/)[^']*')/gi;

export function sanitizeSvg(source: string): string {
  return source.replace(FOREIGN_OBJECT, "").replace(EXTERNAL_HREF, "");
}
