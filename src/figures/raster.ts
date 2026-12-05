/**
 * SVG source to a PNG a terminal can draw, with `@resvg/resvg-js`.
 *
 * Safety: a source over 200 KB, a picture over 4 megapixels, and a source resvg refuses to read are rejected with a
 * one-line reason. The source is sanitized first (`sanitize.ts`), so no external file or URL is loaded. Text is drawn
 * with the system fonts plus the bundled DejaVu Sans subset, so a label never disappears on a bare machine.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg, type ResvgRenderOptions } from "@resvg/resvg-js";
import { sanitizeSvg } from "./sanitize.ts";

/** The largest source a reply may hand the rasterizer. */
const MAX_SOURCE_BYTES = 200 * 1024;
/** The largest picture the rasterizer may produce. */
const MAX_PICTURE_PIXELS = 4_000_000;

/** The font that ships with canvas, for a machine with no system font that covers the labels. */
const FALLBACK_FONT = fileURLToPath(
  new URL("../../assets/fonts/DejaVuSans-subset.ttf", import.meta.url),
);

/**
 * System fonts to draw labels with, when the machine has them, in rough order of preference per platform.
 *
 * resvg's own system font scan (`loadSystemFonts`) spends about 0.4 s starting fontconfig and walking the font
 * directories on every renderer it builds. Building this list once keeps a picture under 5 ms.
 */
const SYSTEM_FONTS = [
  "/usr/share/fonts/TTF/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/noto/NotoSans-Regular.ttf",
  "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
  "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
  "/System/Library/Fonts/Helvetica.ttc",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "C:\\Windows\\Fonts\\segoeui.ttf",
  "C:\\Windows\\Fonts\\arial.ttf",
];

/** The system fonts this machine has, then the bundled one, so a label always finds a glyph. */
const FONT_FILES = [...SYSTEM_FONTS.filter((path) => existsSync(path)), FALLBACK_FONT];

export interface RasterOptions {
  /** The widest picture to produce, in pixels. */
  readonly maxWidthPx: number;
  /** The tallest picture to produce, in pixels. */
  readonly maxHeightPx: number;
}

export type RasterResult =
  | { readonly ok: true; readonly base64: string }
  | { readonly ok: false; readonly error: string };

/** A PNG result per source and target size, so a redraw and a width change read the same picture. */
const cache = new Map<string, RasterResult>();
const CACHE_LIMIT = 32;

function remember(key: string, result: RasterResult): RasterResult {
  cache.set(key, result);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return result;
}

function oneLine(message: string): string {
  return message.replaceAll(/\s+/g, " ").trim();
}

function failure(error: string): RasterResult {
  return { ok: false, error: oneLine(error) };
}

function rendererFor(svg: string, fitToWidth?: number): Resvg {
  const options: ResvgRenderOptions = {
    font: {
      loadSystemFonts: false,
      fontFiles: FONT_FILES,
      defaultFontFamily: "DejaVu Sans",
    },
    logLevel: "off",
  };
  if (fitToWidth !== undefined) options.fitTo = { mode: "width", value: fitToWidth };
  return new Resvg(svg, options);
}

/** The pixel size to draw at, or the reason the picture is refused. */
function targetSize(width: number, height: number, options: RasterOptions): number | string {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    return "the SVG has no usable width and height";
  }
  if (width * height > MAX_PICTURE_PIXELS) {
    const pixels = (width * height) / 1_000_000;
    return `the picture is ${pixels.toFixed(1)} megapixels, over the 4 megapixel limit`;
  }
  const scale = Math.min(1, options.maxWidthPx / width, options.maxHeightPx / height);
  return Math.max(1, Math.round(width * scale));
}

export function rasterizeSvg(source: string, options: RasterOptions): RasterResult {
  const bytes = Buffer.byteLength(source, "utf8");
  if (bytes > MAX_SOURCE_BYTES) {
    return failure(`the SVG source is ${Math.round(bytes / 1024)} KB, over the 200 KB limit`);
  }
  const key = `${options.maxWidthPx}x${options.maxHeightPx}:${source}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  const svg = sanitizeSvg(source);
  let width: number;
  let height: number;
  try {
    // resvg reads the source's own size before it draws, which is what the limit and the fit are measured against.
    const sizing = rendererFor(svg);
    width = sizing.width;
    height = sizing.height;
  } catch {
    return remember(key, failure("the SVG could not be read"));
  }

  const target = targetSize(width, height, options);
  if (typeof target === "string") return remember(key, failure(target));

  try {
    const png = rendererFor(svg, target).render().asPng();
    return remember(key, { ok: true, base64: png.toString("base64") });
  } catch {
    return remember(key, failure("the SVG could not be drawn"));
  }
}
