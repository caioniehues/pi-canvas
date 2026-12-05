/**
 * The figure hook: an assistant text block in, the Markdown runs and Figures to draw out.
 *
 * A closed `svg` fence becomes a picture when the terminal draws pictures and the rasterizer accepts it. A closed
 * `chart` fence becomes a picture the same way, and a Unicode chart when the terminal draws no pictures. Everywhere
 * else the fence stays the code pi draws; a refused SVG fence adds one line that says why, and an invalid or unfinished
 * Chart fence stays exactly as it is.
 */
import { DARK_PALETTE, type ChartPalette } from "../chart/palette.ts";
import { parseChartFence } from "../chart/parse.ts";
import type { ChartSpec } from "../chart/spec.ts";
import { chartSvg } from "../chart/svg.ts";
import { chartText } from "../chart/unicode.ts";
import { splitFences } from "./fences.ts";
import type { FigureInternals } from "./internals.ts";
import type { FiguresHook, Segment } from "./patch.ts";
import { type RasterOptions, rasterizeSvg } from "./raster.ts";

/** The widest a Figure may be drawn. */
const MAX_COLUMNS = 100;
/** The tallest a Figure may be drawn. */
const MAX_ROWS = 30;

/** A Figure is a PNG, so pi's Image never needs its text fallback. */
const IMAGE_THEME = { fallbackColor: (text: string) => text };

function rasterOptions(internals: FigureInternals): RasterOptions {
  const cells = internals.getCellDimensions();
  return {
    maxWidthPx: Math.max(1, Math.round(MAX_COLUMNS * cells.widthPx)),
    maxHeightPx: Math.max(1, Math.round(MAX_ROWS * cells.heightPx)),
  };
}

/** The reason a fence did not become a picture, as one line of Markdown. */
function explanation(error: string): string {
  return `\`svg: ${error.replaceAll("`", "'")}\``;
}

/**
 * A code span that survives Markdown: a backtick run longer than any inside the line, and one space of padding when
 * the line starts or ends with a character Markdown would trim.
 */
function codeSpan(line: string): string {
  const content = line === "" ? "\u00a0" : line;
  const longest = Math.max(0, ...Array.from(content.matchAll(/`+/gu), (match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  const padding = /^[` ]|[` ]$/u.test(content) ? " " : "";
  return `${fence}${padding}${content}${padding}${fence}`;
}

/** The Unicode chart of a spec as Markdown: one code span per line, each ending in a hard line break. */
function chartMarkdown(spec: ChartSpec): string | undefined {
  const lines = chartText(spec, MAX_COLUMNS);
  if (lines.length === 0) return undefined;
  return lines.map((line) => `${codeSpan(line)}  `).join("\n");
}

/** A Figure of one PNG. */
function figure(data: string, key: string, internals: FigureInternals): Segment {
  return {
    kind: "figure",
    key,
    create: () =>
      new internals.Image(data, "image/png", IMAGE_THEME, {
        maxWidthCells: MAX_COLUMNS,
        maxHeightCells: MAX_ROWS,
      }),
  };
}

export function makeHook(
  internals: FigureInternals,
  palette: () => ChartPalette = () => DARK_PALETTE,
): FiguresHook {
  return {
    segments(text: string): readonly Segment[] {
      const blocks = splitFences(text);
      if (!blocks.some((block) => block.kind === "fence")) return [{ kind: "markdown", text }];
      const images = internals.getCapabilities().images;
      const options = rasterOptions(internals);
      const segments: Segment[] = [];
      const markdown = (run: string) => segments.push({ kind: "markdown", text: run });

      for (const block of blocks) {
        if (block.kind === "markdown") {
          markdown(block.text);
          continue;
        }
        if (block.language === "svg") {
          if (!images) {
            markdown(block.fence);
            continue;
          }
          const raster = rasterizeSvg(block.source, options);
          if (!raster.ok) {
            markdown(block.fence);
            markdown(explanation(raster.error));
            continue;
          }
          segments.push(figure(raster.base64, block.source, internals));
          continue;
        }
        const spec = parseChartFence(block.source);
        if (spec === undefined) {
          // Invalid: it never hides content, so the fence stays exactly as pi draws it.
          markdown(block.fence);
          continue;
        }
        const svg = images ? chartSvg(spec, palette()) : undefined;
        const raster = svg === undefined ? undefined : rasterizeSvg(svg, options);
        if (svg === undefined || raster === undefined || !raster.ok) {
          // No pictures, or a picture the rasterizer refused: the Unicode chart still shows the data.
          markdown(chartMarkdown(spec) ?? block.fence);
          continue;
        }
        segments.push(figure(raster.base64, svg, internals));
      }
      return segments;
    },
  };
}
