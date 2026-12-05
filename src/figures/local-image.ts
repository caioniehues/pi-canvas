/**
 * A Markdown image's target read from this machine: the file's bytes and format, or the reason it cannot be drawn.
 * Nothing here reaches the network; the planner decides what to do with a target that is not a file.
 */
import { readFileSync, statSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import type { FigureInternals } from "./internals.ts";

/** The largest file a reply may point at. */
const MAX_BYTES = 10 * 1024 * 1024;

export interface LocalImage {
  /** The file on this machine, as the picture is read from it. */
  readonly path: string;
  /** The file's name, for the label a terminal without pictures shows. */
  readonly name: string;
  readonly mimeType: string;
  readonly base64: string;
  readonly bytes: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export type LocalImageResult =
  | { readonly ok: true; readonly key: string; readonly image: LocalImage }
  | { readonly ok: false; readonly reason: string };

/** A format the terminal's picture path accepts, recognized by the first bytes of the file. */
const FORMATS: readonly {
  readonly mimeType: string;
  readonly matches: (head: Buffer) => boolean;
}[] = [
  {
    mimeType: "image/png",
    matches: (head) => head.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
  },
  {
    mimeType: "image/jpeg",
    matches: (head) => head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff,
  },
  {
    mimeType: "image/gif",
    matches: (head) => ["GIF87a", "GIF89a"].includes(head.subarray(0, 6).toString("latin1")),
  },
  {
    mimeType: "image/webp",
    matches: (head) =>
      head.subarray(0, 4).toString("latin1") === "RIFF" &&
      head.subarray(8, 12).toString("latin1") === "WEBP",
  },
];

/** A file's size, as the label and the refusal line write it. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The file a target names: absolute, or relative to the working directory. Percent-escaped names decode. */
function pathOf(target: string, cwd: string): string {
  let name = target;
  try {
    name = decodeURI(target);
  } catch {
    // A name with a lone `%` is not escaped; it is used as written.
  }
  return isAbsolute(name) ? name : resolve(cwd, name);
}

/**
 * A picture per file, unchanged, so a streaming reply re-reads a 10 MB file once and a redraw reuses its component.
 * The key carries the file's modification time, so a file the agent rewrites is read again. The limit keeps the bytes
 * held for answered replies bounded.
 */
const cache = new Map<string, LocalImageResult & { ok: true }>();
const CACHE_LIMIT = 4;

function remember(key: string, result: LocalImageResult & { ok: true }): void {
  cache.set(key, result);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

export function loadLocalImage(
  target: string,
  cwd: string,
  internals: FigureInternals,
): LocalImageResult {
  const path = pathOf(target, cwd);
  let stat;
  try {
    stat = statSync(path);
  } catch {
    return { ok: false, reason: "the file does not exist" };
  }
  if (!stat.isFile()) return { ok: false, reason: "it is not a file" };
  if (stat.size > MAX_BYTES) {
    return { ok: false, reason: `it is ${formatBytes(stat.size)}, over the 10 MB limit` };
  }
  const key = `${path}:${stat.mtimeMs}:${stat.size}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  let data: Buffer;
  try {
    data = readFileSync(path);
  } catch {
    return { ok: false, reason: "the file could not be read" };
  }
  const format = FORMATS.find((candidate) => candidate.matches(data));
  if (format === undefined)
    return { ok: false, reason: "it is not a PNG, JPEG, GIF or WebP image" };
  const base64 = data.toString("base64");
  const dimensions = internals.getImageDimensions(base64, format.mimeType);
  if (dimensions === null) return { ok: false, reason: "its image header is not readable" };

  const result: LocalImageResult & { ok: true } = {
    ok: true,
    key,
    image: {
      path,
      name: basename(path),
      mimeType: format.mimeType,
      base64,
      bytes: data.length,
      widthPx: dimensions.widthPx,
      heightPx: dimensions.heightPx,
    },
  };
  remember(key, result);
  return result;
}
