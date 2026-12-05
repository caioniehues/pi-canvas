// oxlint-disable eslint/no-control-regex -- this harness reads and strips ANSI and Kitty escape sequences
/**
 * The test harness for seam A: a real pi `AssistantMessageComponent`, canvas installed, and the capability forced.
 *
 * Nothing here reaches into canvas: a test gives a message, renders it, and reads the lines a user would see.
 */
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
