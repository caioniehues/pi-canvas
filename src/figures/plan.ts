/**
 * The figure hook: an assistant text block in, the Markdown runs and Figures to draw out.
 *
 * A closed `svg` fence becomes a picture when the terminal draws pictures and the rasterizer accepts it. A Markdown
 * image whose target is a file on this machine becomes a picture the same way, and so does a closed `chart` fence. A
 * terminal without pictures shows a Chart fence as a Unicode chart. Once the reply is complete, a table that qualifies
 * gets a Table chart after it. Everywhere else the reply stays the Markdown pi draws, a refused figure adds one line
 * that says why, and an invalid or unfinished Chart fence stays exactly as it is.
 */
import { DARK_PALETTE, type ChartPalette } from "../chart/palette.ts";
import { parseChartFence } from "../chart/parse.ts";
import { findTables, parseTableChart } from "../chart/table.ts";
import type { ChartSpec } from "../chart/spec.ts";
import { chartSvg } from "../chart/svg.ts";
import { chartText } from "../chart/unicode.ts";
import type { FiguresSettings } from "../settings.ts";
import { splitFences } from "./fences.ts";
import type { FigureInternals } from "./internals.ts";
import { formatBytes, loadLocalImage, type LocalImage } from "./local-image.ts";
import type { FiguresHook, Segment } from "./patch.ts";
import { type RasterOptions, rasterizeSvg } from "./raster.ts";

/** The widest a Figure may be drawn. */
const MAX_COLUMNS = 100;

/** A Figure is a PNG, or an image pi-tui turns into one, so pi's Image never needs its text fallback. */
const IMAGE_THEME = { fallbackColor: (text: string) => text };

/** A line that is nothing but a Markdown image. An image inside a sentence stays as pi draws it. */
const IMAGE_LINE =
  /^ {0,3}!\[([^\]\n]*)\]\([ \t]*(<[^>\n]*>|[^()\s]*)(?:[ \t]+["'][^"'\n]*["'])?[ \t]*\)[ \t]*$/;
/** A target that names something other than a file: a URL, a scheme such as `data:`, or a protocol-relative host. */
const REMOTE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const HTTP = /^https?:/i;

function rasterOptions(internals: FigureInternals, maxRows: number): RasterOptions {
  const cells = internals.getCellDimensions();
  return {
    maxWidthPx: Math.max(1, Math.round(MAX_COLUMNS * cells.widthPx)),
    maxHeightPx: Math.max(1, Math.round(maxRows * cells.heightPx)),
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
function figure(
  data: string,
  key: string,
  source: string,
  internals: FigureInternals,
  maxRows: number,
): Segment {
  return {
    kind: "figure",
    key,
    source,
    create: () =>
      new internals.Image(data, "image/png", IMAGE_THEME, {
        maxWidthCells: MAX_COLUMNS,
        maxHeightCells: maxRows,
      }),
  };
}

/** The reason an image did not become a picture, as one line of Markdown. */
function refusal(target: string, reason: string): string {
  return `\`image: ${target.replaceAll("`", "'")} ${reason}\``;
}

/** The source Ctrl+O shows below a Local image: the Markdown line the model wrote, drawn as code. */
function sourceLine(line: string): string {
  return ["```md", line, "```"].join("\n");
}

/** What a terminal without pictures shows in place of a Local image: its name, its size and its dimensions. */
function label(image: LocalImage): string {
  return `[Image: ${image.name} ${formatBytes(image.bytes)} ${image.widthPx}x${image.heightPx}]`;
}

/** A Markdown run cut into its text and the image lines between it. */
type Run =
  | { readonly kind: "text"; readonly text: string }
  | {
      readonly kind: "image";
      readonly line: string;
      readonly alt: string;
      readonly target: string;
    };

/** The Markdown cut into its other lines and the standalone image lines between them. */
function splitImages(text: string): readonly Run[] {
  const runs: Run[] = [];
  let lines: string[] = [];
  const flush = (): void => {
    if (lines.length > 0) runs.push({ kind: "text", text: lines.join("\n") });
    lines = [];
  };
  for (const line of text.split("\n")) {
    const match = IMAGE_LINE.exec(line);
    const target = match?.[2];
    if (match === null || target === undefined) {
      lines.push(line);
      continue;
    }
    flush();
    runs.push({
      kind: "image",
      line,
      alt: match[1] ?? "",
      target: target.replace(/^<(.*)>$/, "$1"),
    });
  }
  flush();
  return runs;
}

/** One image line as the segments it is drawn as. */
function imageSegment(
  run: Run & { kind: "image" },
  cwd: string,
  internals: FigureInternals,
  pictures: boolean,
  maxRows: number,
): Segment {
  if (REMOTE.test(run.target)) {
    // A Figure never fetches: an http(s) image stays a link, and any other scheme stays the Markdown pi draws.
    const text = HTTP.test(run.target) ? run.alt || run.target : "";
    return { kind: "markdown", text: text === "" ? run.line : `[${text}](${run.target})` };
  }
  const loaded = loadLocalImage(run.target, cwd, internals);
  if (!loaded.ok) {
    return { kind: "markdown", text: `${run.line}\n\n${refusal(run.target, loaded.reason)}` };
  }
  if (!pictures) return { kind: "markdown", text: label(loaded.image) };
  const { image } = loaded;
  return {
    kind: "figure",
    key: loaded.key,
    source: sourceLine(run.line),
    create: () =>
      new internals.Image(
        image.base64,
        image.mimeType,
        IMAGE_THEME,
        { maxWidthCells: MAX_COLUMNS, maxHeightCells: maxRows, filename: image.path },
        { widthPx: image.widthPx, heightPx: image.heightPx },
      ),
  };
}

/** A Markdown run, with a Table chart after each table that qualifies and is drawn. */
function markdownSegments(
  text: string,
  tableCharts: boolean,
  internals: FigureInternals,
  options: RasterOptions,
  maxRows: number,
  palette: () => ChartPalette,
): readonly Segment[] {
  const tables = tableCharts ? findTables(text) : [];
  if (tables.length === 0) return [{ kind: "markdown", text }];
  const lines = text.split("\n");
  const segments: Segment[] = [];
  let from = 0;
  for (const table of tables) {
    const spec = parseTableChart(table.markdown);
    if (spec === undefined) continue;
    const svg = chartSvg(spec, palette());
    const raster = rasterizeSvg(svg, options);
    if (!raster.ok) continue;
    // The table stays in the reply; the chart is drawn after the row that ends it.
    segments.push({ kind: "markdown", text: lines.slice(from, table.end + 1).join("\n") });
    segments.push(figure(raster.base64, svg, table.markdown, internals, maxRows));
    from = table.end + 1;
  }
  if (from === 0) return [{ kind: "markdown", text }];
  segments.push({ kind: "markdown", text: lines.slice(from).join("\n") });
  return segments;
}

export function makeHook(
  internals: FigureInternals,
  cwd: () => string,
  showImages: () => boolean,
  figures: () => FiguresSettings,
  palette: () => ChartPalette = () => DARK_PALETTE,
): FiguresHook {
  return {
    segments(text: string, complete: boolean): readonly Segment[] {
      const settings = figures();
      // Off: pi draws the block exactly as it always does, so the patch has nothing to add.
      if (!settings.enabled) return [{ kind: "markdown", text }];
      // Most replies hold neither, and this runs on every streaming update.
      if (
        !text.includes("![") &&
        !/(?:`{3,}|~{3,})/.test(text) &&
        !(complete && text.includes("|"))
      )
        return [{ kind: "markdown", text }];
      // pi's own `terminal.showImages` opt-out, which pi applies to tool output only.
      const pictures = Boolean(internals.getCapabilities().images) && showImages();
      // A Table chart is drawn only once the reply is complete, so a growing table never redraws its chart.
      const tableCharts = complete && pictures && settings.tableCharts;
      const options = rasterOptions(internals, settings.maxRows);
      const segments: Segment[] = [];
      for (const block of splitFences(text)) {
        if (block.kind === "markdown") {
          for (const run of splitImages(block.text)) {
            if (run.kind === "image") {
              segments.push(imageSegment(run, cwd(), internals, pictures, settings.maxRows));
              continue;
            }
            segments.push(
              ...markdownSegments(
                run.text,
                tableCharts,
                internals,
                options,
                settings.maxRows,
                palette,
              ),
            );
          }
          continue;
        }
        const language = block.info.trim().toLowerCase();
        if (!block.closed || (language !== "svg" && language !== "chart")) {
          segments.push({ kind: "markdown", text: block.fence });
          continue;
        }
        if (language === "chart") {
          const spec = parseChartFence(block.source);
          if (spec === undefined) {
            // Invalid: it never hides content, so the fence stays exactly as pi draws it.
            segments.push({ kind: "markdown", text: block.fence });
            continue;
          }
          const svg = pictures ? chartSvg(spec, palette()) : undefined;
          const raster = svg === undefined ? undefined : rasterizeSvg(svg, options);
          if (svg === undefined || raster === undefined || !raster.ok) {
            // No pictures, or a picture the rasterizer refused: the Unicode chart still shows the data.
            segments.push({ kind: "markdown", text: chartMarkdown(spec) ?? block.fence });
            continue;
          }
          segments.push(figure(raster.base64, svg, block.fence, internals, settings.maxRows));
          continue;
        }
        if (!pictures) {
          segments.push({ kind: "markdown", text: block.fence });
          continue;
        }
        const raster = rasterizeSvg(block.source, options);
        if (!raster.ok) {
          segments.push({ kind: "markdown", text: block.fence });
          segments.push({ kind: "markdown", text: explanation(raster.error) });
          continue;
        }
        segments.push(
          figure(raster.base64, block.source, block.fence, internals, settings.maxRows),
        );
      }
      return segments;
    },
  };
}
