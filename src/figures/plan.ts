/**
 * The figure hook: an assistant text block in, the Markdown runs and Figures to draw out.
 *
 * A closed `svg` fence becomes a picture when the terminal draws pictures and the rasterizer accepts it. Everywhere
 * else the fence stays the code pi draws, and a refused fence adds one line that says why.
 */
import type { FigureInternals } from "./internals.ts";
import { splitFences } from "./fences.ts";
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

export function makeHook(internals: FigureInternals, showImages: () => boolean): FiguresHook {
  return {
    segments(text: string): readonly Segment[] {
      const blocks = splitFences(text);
      if (!blocks.some((block) => block.kind === "svg")) return [{ kind: "markdown", text }];
      if (!internals.getCapabilities().images || !showImages()) {
        return [{ kind: "markdown", text }];
      }
      const options = rasterOptions(internals);
      const segments: Segment[] = [];
      for (const block of blocks) {
        if (block.kind === "markdown") {
          segments.push({ kind: "markdown", text: block.text });
          continue;
        }
        const raster = rasterizeSvg(block.source, options);
        if (!raster.ok) {
          segments.push({ kind: "markdown", text: block.fence });
          segments.push({ kind: "markdown", text: explanation(raster.error) });
          continue;
        }
        const data = raster.base64;
        segments.push({
          kind: "figure",
          key: block.source,
          create: () =>
            new internals.Image(data, "image/png", IMAGE_THEME, {
              maxWidthCells: MAX_COLUMNS,
              maxHeightCells: MAX_ROWS,
            }),
        });
      }
      return segments;
    },
  };
}
