/**
 * The figure hook: an assistant text block in, the Markdown runs and Figures to draw out.
 *
 * A closed `svg` fence becomes a picture when the terminal draws pictures and the rasterizer accepts it. A Markdown
 * image whose target is a file on this machine becomes a picture the same way. Everywhere else the reply stays the
 * Markdown pi draws, and a refused figure adds one line that says why.
 */
import type { FigureInternals } from "./internals.ts";
import { splitFences } from "./fences.ts";
import { formatBytes, loadLocalImage, type LocalImage } from "./local-image.ts";
import type { FiguresHook, Segment } from "./patch.ts";
import { type RasterOptions, rasterizeSvg } from "./raster.ts";

/** The widest a Figure may be drawn. */
const MAX_COLUMNS = 100;
/** The tallest a Figure may be drawn. */
const MAX_ROWS = 30;

/** A Figure is a PNG, or an image pi-tui turns into one, so pi's Image never needs its text fallback. */
const IMAGE_THEME = { fallbackColor: (text: string) => text };

/** A line that is nothing but a Markdown image. An image inside a sentence stays as pi draws it. */
const IMAGE_LINE =
  /^ {0,3}!\[([^\]\n]*)\]\([ \t]*(<[^>\n]*>|[^()\s]*)(?:[ \t]+["'][^"'\n]*["'])?[ \t]*\)[ \t]*$/;
/** A target that names something other than a file: a URL, a scheme such as `data:`, or a protocol-relative host. */
const REMOTE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const HTTP = /^https?:/i;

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
        { maxWidthCells: MAX_COLUMNS, maxHeightCells: MAX_ROWS, filename: image.path },
        { widthPx: image.widthPx, heightPx: image.heightPx },
      ),
  };
}

export function makeHook(
  internals: FigureInternals,
  cwd: () => string,
  showImages: () => boolean,
): FiguresHook {
  return {
    segments(text: string): readonly Segment[] {
      // Most replies hold neither, and this runs on every streaming update.
      if (!text.includes("![") && !/(?:`{3,}|~{3,})/.test(text))
        return [{ kind: "markdown", text }];
      // pi's own `terminal.showImages` opt-out, which pi applies to tool output only.
      const pictures = Boolean(internals.getCapabilities().images) && showImages();
      const options = rasterOptions(internals);
      const segments: Segment[] = [];
      for (const block of splitFences(text)) {
        if (block.kind === "markdown") {
          for (const run of splitImages(block.text)) {
            segments.push(
              run.kind === "text"
                ? { kind: "markdown", text: run.text }
                : imageSegment(run, cwd(), internals, pictures),
            );
          }
          continue;
        }
        if (!block.closed || block.info.toLowerCase() !== "svg" || !pictures) {
          segments.push({ kind: "markdown", text: block.fence });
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
          source: block.fence,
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
