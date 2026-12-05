// oxlint-disable eslint/no-control-regex -- this harness reads and strips ANSI and Kitty escape sequences
/**
 * The test harness for seam A: a real pi `AssistantMessageComponent`, canvas installed, and the capability forced.
 *
 * Nothing here reaches into canvas: a test gives a message, renders it, and reads the lines a user would see.
 */
import { createRequire } from "node:module";
import {
  AssistantMessageComponent,
  getMarkdownTheme,
  initTheme,
  type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { setCapabilities, setImageTranscoder } from "@earendil-works/pi-tui";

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
export interface Picture {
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

/** pi's duck-typed expansion call, as `InteractiveMode.setToolsExpanded` makes it on each chat child. */
export function setExpanded(component: object, expanded: boolean): void {
  (component as { setExpanded(expanded: boolean): void }).setExpanded(expanded);
}

/** What the extension factory returns for pi: the events it registered and the warnings it showed. */
export interface Loaded {
  readonly api: ExtensionAPI;
  readonly warnings: string[];
  shutdown(): Promise<void>;
  start(): Promise<void>;
  /** Fires one pi event with the event a run of that kind carries. */
  emit(name: string, event: unknown): Promise<void>;
}

/** The part of pi's settings that canvas reads. */
export interface PiSettings {
  readonly terminal?: { readonly showImages?: boolean };
}

/** A pi run: one `on` registry, pi's settings and a UI that records warnings. */
export function fakePi(
  options: {
    readonly cwd?: string;
    readonly expanded?: () => boolean;
    readonly settings?: PiSettings;
    /** The theme the session reports, or undefined for a pi with no theme. */
    readonly theme?: unknown;
    /** The run mode pi reports, interactive unless a test says otherwise. */
    readonly mode?: "tui" | "rpc" | "json" | "print";
  } = {},
): Loaded {
  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const warnings: string[] = [];
  const ctx = {
    cwd: options.cwd ?? process.cwd(),
    mode: options.mode ?? "tui",
    ui: {
      notify: (message: string, type?: string) => {
        if (type === "warning") warnings.push(message);
      },
      getToolsExpanded: options.expanded ?? (() => false),
      theme: options.theme,
    },
  };
  const api = {
    on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) => {
      handlers.set(name, [...(handlers.get(name) ?? []), handler]);
    },
    getSettings: () => options.settings ?? {},
  } as unknown as ExtensionAPI;
  const run = async (name: string, event: unknown = {}) => {
    for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
  };
  return {
    api,
    warnings,
    shutdown: () => run("session_shutdown"),
    start: () => run("session_start"),
    emit: (name, event) => run(name, event),
  };
}
