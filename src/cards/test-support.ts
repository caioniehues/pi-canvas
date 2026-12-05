/**
 * The test harness for seam B: the tool renderer that `registerToolRenderer` resolves, driven the way pi's `ToolExecutionComponent`
 * drives it. A test gives a row its arguments, its result and its lifecycle flags, renders it, and reads the lines a
 * user would see. Every `loadCards()` call owns a throwaway agent directory, so no test reads the user's
 * `canvas.json`.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import {
  type ExtensionAPI,
  initTheme,
  type Theme,
  type ToolRendererResolver,
  type ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import { makeCards } from "../../cards.ts";

const codes = new Map<string, number>();

let themeReady = false;

/** pi's diff and code highlighter paint from pi's own theme, which pi initializes at startup. */
export function preparePiTheme(): void {
  if (themeReady) return;
  initTheme("dark");
  themeReady = true;
}

/** The 256-color index the test theme paints a token with. */
function colorCode(token: string): number {
  let code = codes.get(token);
  if (code === undefined) {
    code = 16 + codes.size;
    codes.set(token, code);
  }
  return code;
}

/** The escape sequence the test theme paints a token with. */
export function fgOf(token: string): string {
  return `\x1b[38;5;${colorCode(token)}m`;
}

/** The escape sequence the test theme paints a token's background with. */
export function bgOf(token: string): string {
  return `\x1b[48;5;${colorCode(token)}m`;
}

/** A theme whose tokens are distinct escape codes, so a test can tell which token painted what. */
const theme = {
  fg: (token: string, value: string) => `${fgOf(token)}${value}\x1b[39m`,
  bg: (token: string, value: string) => `\x1b[48;5;${colorCode(token)}m${value}\x1b[49m`,
  getBgAnsi: (token: string) => `\x1b[48;5;${colorCode(token)}m`,
  bold: (value: string) => `\x1b[1m${value}\x1b[22m`,
  italic: (value: string) => value,
  underline: (value: string) => value,
  inverse: (value: string) => value,
} as unknown as Theme;

/** The lines with every escape sequence removed and trailing spaces dropped, as the user reads them. */
export function plain(lines: readonly string[]): string {
  return lines.map((line) => stripVTControlCharacters(line).trimEnd()).join("\n");
}

/** The tool renderer the extension registered with pi, the events it subscribed to, and a lookup by tool name. */
export interface Loaded {
  renderer: ToolRendererResolver;
  /** The agent directory this load reads, which the test writes `canvas.json` into. */
  agentDir: string;
  /** The warnings the entry showed at session start. */
  warnings: string[];
  /** Every custom session entry the entry persisted, in order. */
  appended: readonly { customType: string; data: unknown }[];
  /** Every command name the entry asked pi to register, in order. */
  registeredCommands: readonly string[];
  card(toolName: string): ToolRenderers;
  /** Fires `session_start`, as pi does once the session is ready. */
  start(): Promise<void>;
  /** Fires one pi event the extension subscribed to, with the session context pi gives it. */
  emit(name: string, event: unknown): Promise<void>;
}

/** Where a load reads `canvas.json`, and a file to write there before the entry loads. */
export interface LoadOptions {
  readonly agentDir?: string;
  readonly canvas?: unknown;
  /** The session entries pi hands the load at `session_start`, as a resumed session has them. */
  readonly entries?: readonly unknown[];
  /** The tools `pi.getActiveTools()` lists; `["codemode"]` when omitted. */
  readonly activeTools?: readonly string[] | undefined;
}

/**
 * Loads the extension into a fake pi and returns what it registered. Like seam A's `fakePi`, every load owns a
 * throwaway agent directory, so no test reads the user's `canvas.json`.
 */
export function loadCards(options: LoadOptions = {}): Loaded {
  const agentDir = options.agentDir ?? mkdtempSync(join(tmpdir(), "canvas-cards-"));
  process.env.PI_CODING_AGENT_DIR = agentDir;
  if (options.canvas !== undefined) {
    writeFileSync(join(agentDir, "canvas.json"), JSON.stringify(options.canvas));
  }
  let resolver: ToolRendererResolver | undefined;
  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const registeredCommands: string[] = [];
  const appended: { customType: string; data: unknown }[] = [];
  const warnings: string[] = [];
  const ctx = {
    cwd: "/project",
    mode: "tui",
    sessionManager: {
      getEntries: () => [...(options.entries ?? [])],
    },
    ui: {
      notify: (message: string, type?: string) => {
        if (type === "warning") warnings.push(message);
      },
    },
  };
  const api = {
    on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) => {
      handlers.set(name, [...(handlers.get(name) ?? []), handler]);
    },
    registerToolRenderer: (value: ToolRendererResolver) => {
      resolver = value;
    },
    registerCommand: (name: string) => {
      registeredCommands.push(name);
    },
    appendEntry: (customType: string, data?: unknown) => {
      appended.push({ customType, data });
    },
    getActiveTools: () => [...(options.activeTools ?? ["codemode"])],
  } as unknown as ExtensionAPI;
  makeCards()(api);
  if (resolver === undefined) throw new Error("cards registered no tool renderer");
  const registered = resolver;
  return {
    renderer: registered,
    agentDir,
    warnings,
    appended,
    registeredCommands,
    card: (toolName) => {
      const renderers = registered(toolName, () => undefined);
      if (renderers === undefined) throw new Error(`${toolName} resolved to no card`);
      return renderers;
    },
    start: async () => {
      for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
    },
    emit: async (name, event) => {
      for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
    },
  };
}

/** One `ToolExecutionComponent`: the state pi keeps for it and the lifecycle flags pi reports. */
export interface Row {
  state: Record<string, unknown>;
  args: unknown;
  executionStarted: boolean;
  argsComplete: boolean;
  isPartial: boolean;
  isError: boolean;
  expanded: boolean;
  outputPad: number;
  durationMs?: number | undefined;
  result?:
    | { content: { type: "text"; text: string }[]; details?: unknown; nestedCalls?: unknown }
    | undefined;
  /** Redraws the card asked for since it was built, as pi counts them. */
  invalidations: number;
  callComponent?: Component | undefined;
  resultComponent?: Component | undefined;
}

/** A fresh row for the given arguments, before execution starts. */
export function newRow(args: unknown): Row {
  return {
    state: {},
    args,
    executionStarted: false,
    argsComplete: false,
    isPartial: true,
    isError: false,
    expanded: false,
    outputPad: 1,
    invalidations: 0,
  };
}

/** A row whose call is running, with the result so far when the tool has streamed one. */
export function running(args: unknown, partial?: string): Row {
  const row = newRow(args);
  row.argsComplete = true;
  row.executionStarted = true;
  if (partial !== undefined) row.result = { content: [text(partial)] };
  return row;
}

/** What a settled row reports besides its output. */
export interface SettledOptions {
  isError?: boolean;
  details?: unknown;
  nestedCalls?: unknown;
  durationMs?: number;
  expanded?: boolean;
}

/** A row whose call has settled with the given text result. */
export function settled(args: unknown, output: string, options: SettledOptions = {}): Row {
  const row = running(args, output);
  row.isPartial = false;
  row.isError = options.isError ?? false;
  row.durationMs = options.durationMs;
  row.expanded = options.expanded ?? false;
  row.result = {
    content: [text(output)],
    details: options.details,
    nestedCalls: options.nestedCalls,
  };
  return row;
}

type Context = Parameters<NonNullable<ToolRenderers["renderCall"]>>[2];

function context(row: Row, lastComponent: Component | undefined): Context {
  return {
    args: row.args,
    toolCallId: "call-1",
    invalidate: () => {
      row.invalidations++;
    },
    lastComponent,
    state: row.state,
    cwd: "/project",
    executionStarted: row.executionStarted,
    argsComplete: row.argsComplete,
    isPartial: row.isPartial,
    expanded: row.expanded,
    showImages: false,
    isError: row.isError,
    durationMs: row.isPartial ? undefined : row.durationMs,
    outputPad: row.outputPad,
    keyText: () => "ctrl+o",
    keyHint: (_id: string, description: string) => `ctrl+o ${description}`,
  } as unknown as Context;
}

/** Runs one render pass and returns the lines of both slots, escape sequences kept. */
export function draw(renderers: ToolRenderers, row: Row, width = 60): string[] {
  const call = renderers.renderCall?.(row.args, theme, context(row, row.callComponent));
  if (call !== undefined) row.callComponent = call;
  if (row.result) {
    // pi hands the whole tool result message to the renderer, `nestedCalls` included.
    type Result = Parameters<NonNullable<ToolRenderers["renderResult"]>>[0];
    const result = renderers.renderResult?.(
      {
        content: row.result.content,
        details: row.result.details,
        nestedCalls: row.result.nestedCalls,
      } as Result,
      { expanded: row.expanded, isPartial: row.isPartial },
      theme,
      context(row, row.resultComponent),
    );
    if (result !== undefined) row.resultComponent = result;
  }
  return [
    ...(row.callComponent?.render(width) ?? []),
    ...(row.resultComponent?.render(width) ?? []),
  ];
}

/** A text content block. */
export function text(value: string): { type: "text"; text: string } {
  return { type: "text", text: value };
}
