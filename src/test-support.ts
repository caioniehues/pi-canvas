// oxlint-disable eslint/no-control-regex -- this harness reads and strips ANSI and Kitty escape sequences
/**
 * The test harness for seam A: a real pi `AssistantMessageComponent`, canvas installed, and the capability forced.
 *
 * Nothing here reaches into canvas: a test gives a message, renders it, and reads the lines a user would see. It also
 * reads the pixels of a PNG the rasterizer drew, the way a terminal does, so a test can ask what a picture shows.
 */
import { inflateSync } from "node:zlib";
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AssistantMessageComponent,
  getMarkdownTheme,
  initTheme,
  type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { type Component, setCapabilities, setImageTranscoder } from "@earendil-works/pi-tui";

const ANSI =
  /\x1b\[[0-9;]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][A-Za-z0-9]|\x1b[=>]/g;

let themeReady = false;

/** pi's Markdown needs a theme, and pi loads it once per process. */
export function prepareTheme(): void {
  if (themeReady) return;
  initTheme("omarchy-system");
  themeReady = true;
}

/** The terminal draws pictures. */
export function kitty(): void {
  setCapabilities({ images: "kitty", trueColor: true, hyperlinks: false });
}

/** The terminal draws no pictures. */
export function noImages(): void {
  setCapabilities({ images: null, trueColor: true, hyperlinks: false });
}

// --- Reading a PNG the rasterizer drew --------------------------------------------------------------------------
//
// A PNG from the rasterizer is 8-bit RGBA, which keeps this decoder short: an inflate and the five scanline filters
// of the spec. A test uses it to ask what a picture really shows, not only that one was sent.

interface Png {
  readonly width: number;
  readonly height: number;
  /** RGBA, four bytes per pixel. */
  readonly pixels: Buffer;
}

function paeth(left: number, above: number, upperLeft: number): number {
  const estimate = left + above - upperLeft;
  const toLeft = Math.abs(estimate - left);
  const toAbove = Math.abs(estimate - above);
  const toUpperLeft = Math.abs(estimate - upperLeft);
  if (toLeft <= toAbove && toLeft <= toUpperLeft) return left;
  return toAbove <= toUpperLeft ? above : upperLeft;
}

function decode(base64: string): Png {
  const png = Buffer.from(base64, "base64");
  let offset = 8;
  let width = 0;
  let height = 0;
  const data: Buffer[] = [];
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6)
        throw new Error(`unexpected PNG format ${body[8]}/${body[9]}`);
    }
    if (type === "IDAT") data.push(body);
    if (type === "IEND") break;
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? (pixels[y * stride + x - 4] ?? 0) : 0;
      const above = y >= 1 ? (pixels[(y - 1) * stride + x] ?? 0) : 0;
      const upperLeft = x >= 4 && y >= 1 ? (pixels[(y - 1) * stride + x - 4] ?? 0) : 0;
      const value = line[x] ?? 0;
      const undone =
        filter === 0
          ? value
          : filter === 1
            ? value + left
            : filter === 2
              ? value + above
              : filter === 3
                ? value + Math.floor((left + above) / 2)
                : value + paeth(left, above, upperLeft);
      pixels[y * stride + x] = undone & 0xff;
    }
  }
  return { width, height, pixels };
}

/** The colour of one pixel, as the terminal receives it. */
export function pixelAt(
  base64: string,
  x: number,
  y: number,
): readonly [number, number, number, number] {
  const { width, pixels } = decode(base64);
  const at = (y * width + x) * 4;
  return [pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0, pixels[at + 3] ?? 0];
}

/** Whether the picture holds an opaque pixel close to `hex`, within `tolerance` per channel. */
export function hasColor(base64: string, hex: string, tolerance = 8): boolean {
  const channels = (hex.slice(1).match(/../gu) ?? []).map((part) => Number.parseInt(part, 16));
  const [red = 0, green = 0, blue = 0] = channels;
  const { pixels } = decode(base64);
  for (let index = 0; index < pixels.length; index += 4) {
    if ((pixels[index + 3] ?? 0) < 200) continue;
    if (Math.abs((pixels[index] ?? 0) - red) > tolerance) continue;
    if (Math.abs((pixels[index + 1] ?? 0) - green) > tolerance) continue;
    if (Math.abs((pixels[index + 2] ?? 0) - blue) > tolerance) continue;
    return true;
  }
  return false;
}

/** How many pixels of the picture are not fully transparent. */
export function countOpaquePixels(base64: string): number {
  const { pixels } = decode(base64);
  let count = 0;
  for (let index = 3; index < pixels.length; index += 4) {
    if ((pixels[index] ?? 0) !== 0) count += 1;
  }
  return count;
}

/** The part of photon's API pi's own transcoder uses. */
interface Photon {
  readonly PhotonImage: {
    new_from_byteslice(bytes: Uint8Array): { get_bytes(): Uint8Array; free(): void };
  };
}

/**
 * Registers the PNG transcoder the way pi's interactive mode does at startup (pi's `loadPngTranscoder`): photon turns
 * a JPEG, GIF or WebP into the PNG that the Kitty protocol takes. A Kitty terminal without it draws a text fallback.
 */
export function useImageTranscoder(): void {
  const require = createRequire(import.meta.url);
  const photon = require("@silvia-odwyer/photon-node") as Photon;
  setImageTranscoder((base64: string) => {
    const image = photon.PhotonImage.new_from_byteslice(Buffer.from(base64, "base64"));
    try {
      return Buffer.from(image.get_bytes()).toString("base64");
    } finally {
      image.free();
    }
  });
}

/** An assistant reply whose content is one text block, as pi receives it. */
export function reply(text: string): {
  role: "assistant";
  content: { type: "text"; text: string }[];
} {
  return { role: "assistant", content: [{ type: "text", text }] };
}

/** The lines pi's assistant message component draws for a message. */
export function renderReply(message: { content: unknown[] }, width: number): readonly string[] {
  prepareTheme();
  const component = new AssistantMessageComponent(
    message as never,
    false,
    getMarkdownTheme(),
    "Thinking...",
    1,
    [],
  );
  return component.render(width);
}

/** A line that carries a Kitty or iTerm2 picture. pi-tui reads image lines the same way. */
export function pictureLines(lines: readonly string[]): readonly string[] {
  return lines.filter((line) => line.includes("\x1b_G") || line.includes("\x1b]1337;File="));
}

/** The lines with every escape sequence removed, so text assertions read as the user sees them. */
export function plain(lines: readonly string[]): readonly string[] {
  return lines.map((line) => line.replace(ANSI, ""));
}

/** One picture as the terminal receives it: its Kitty controls and its base64 payload, chunks joined. */
interface Picture {
  readonly controls: string;
  readonly base64: string;
}

/** Every picture in the rendered lines, in order. */
export function pictures(lines: readonly string[]): readonly Picture[] {
  const found: { controls: string; base64: string }[] = [];
  for (const line of pictureLines(lines)) {
    for (const part of line.matchAll(/\x1b_G([^;]*);([^\x1b]*)\x1b\\/g)) {
      const controls = part[1] ?? "";
      const payload = part[2] ?? "";
      const last = found.at(-1);
      if (controls.includes("a=T") || last === undefined || !controls.includes("m=")) {
        found.push({ controls, base64: payload });
      } else {
        found[found.length - 1] = { controls: last.controls, base64: last.base64 + payload };
      }
    }
  }
  return found;
}

/** One value of a Kitty control list, such as `c=12`. */
export function control(controls: string, name: string): number | undefined {
  const match = new RegExp(`(?:^|,)${name}=(\\d+)`).exec(controls);
  return match?.[1] === undefined ? undefined : Number.parseInt(match[1], 10);
}

/**
 * What a reply shows directly below a picture: its rows follow the Kitty sequence, which reserves the picture's
 * height, and the rows there are trimmed so a test reads the spacing and the text, not the padding.
 */
export function rowsBelowPicture(lines: readonly string[]): string[] {
  const at = lines.findIndex((line) => pictureLines([line]).length > 0);
  const rows = control(pictures(lines)[0]?.controls ?? "", "r") ?? 0;
  return at < 0 ? [] : lines.slice(at + rows).map((line) => (plain([line])[0] ?? "").trim());
}

/** pi's duck-typed expansion call, as `InteractiveMode.setToolsExpanded` makes it on each chat child. */
export function setExpanded(component: object, expanded: boolean): void {
  (component as { setExpanded(expanded: boolean): void }).setExpanded(expanded);
}

/** A command the extension registered: `/canvas` in canvas, and whatever a test invokes. */
export interface FakeCommand {
  readonly description?: string;
  readonly handler: (args: string, ctx: unknown) => unknown;
}

/** The component factory pi's `ctx.ui.custom` takes, narrowed to what a test drives. */
export type CustomFactory = (
  tui: { requestRender(): void },
  theme: unknown,
  keybindings: unknown,
  done: (result: unknown) => void,
) => Component;

/** What the extension factory returns for pi: the events and commands it registered, and what its UI showed. */
export interface Loaded {
  readonly api: ExtensionAPI;
  readonly warnings: string[];
  /** The agent directory this pi reads, which the test writes `canvas.json` into. */
  readonly agentDir: string;
  /** The context pi hands a command handler. */
  readonly ctx: unknown;
  /** Every command name the entry asked pi to register, in order: pi renames a duplicate, so a test counts them. */
  readonly registeredCommands: readonly string[];
  command(name: string): FakeCommand | undefined;
  shutdown(): Promise<void>;
  start(): Promise<void>;
  /** Fires one pi event with the event a run of that kind carries. */
  emit(name: string, event: unknown): Promise<void>;
}

/** The part of pi's settings that canvas reads. */
export interface PiSettings {
  readonly terminal?: { readonly showImages?: boolean };
}

/**
 * A pi run: one `on` and one command registry, pi's settings, a UI that records notifications, and an agent
 * directory of its own, so once canvas reads `canvas.json` no test touches the user's file.
 */
export function fakePi(
  options: {
    readonly cwd?: string;
    readonly expanded?: () => boolean;
    readonly settings?: PiSettings;
    /** The theme the session reports, or undefined for a pi with no theme. */
    readonly theme?: unknown;
    /** The run mode pi reports, interactive unless a test says otherwise. */
    readonly mode?: "tui" | "rpc" | "json" | "print";
    /** Drives `ctx.ui.custom`: the factory, run the way pi's own TUI runs it, until `done()` is called. */
    readonly custom?: (factory: CustomFactory) => Promise<unknown>;
    readonly agentDir?: string;
  } = {},
): Loaded {
  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const commands = new Map<string, FakeCommand>();
  const registeredCommands: string[] = [];
  const warnings: string[] = [];
  const agentDir = options.agentDir ?? mkdtempSync(join(tmpdir(), "canvas-agent-"));
  process.env.PI_CODING_AGENT_DIR = agentDir;
  const ctx = {
    cwd: options.cwd ?? process.cwd(),
    mode: options.mode ?? "tui",
    ui: {
      notify: (message: string, type?: string) => {
        if (type === "warning") warnings.push(message);
      },
      getToolsExpanded: options.expanded ?? (() => false),
      theme: options.theme,
      custom: (factory: CustomFactory) =>
        options.custom === undefined
          ? Promise.reject(new Error("fakePi: no custom UI driver"))
          : options.custom(factory),
    },
  };
  const api = {
    on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) => {
      handlers.set(name, [...(handlers.get(name) ?? []), handler]);
    },
    registerCommand: (name: string, command: FakeCommand) => {
      registeredCommands.push(name);
      commands.set(name, command);
    },
    // A seam A test draws replies, not tool rows; the cards harness registers the renderer it drives.
    registerToolRenderer: () => {},
    getSettings: () => options.settings ?? {},
  } as unknown as ExtensionAPI;
  const run = async (name: string, event: unknown = {}) => {
    for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
  };
  return {
    api,
    warnings,
    agentDir,
    ctx,
    registeredCommands,
    command: (name: string) => commands.get(name),
    shutdown: () => run("session_shutdown"),
    start: () => run("session_start"),
    emit: (name, event) => run(name, event),
  };
}
