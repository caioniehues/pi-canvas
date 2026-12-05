// oxlint-disable eslint/no-control-regex -- a card restores its background after every reset sequence it draws
/**
 * One card per tool call: the call and its result drawn together in a single frame, with a live spinner and timer.
 *
 * pi renders a row's call slot and result slot separately; the card lives in the call slot, reads the result that
 * `renderResult` stored on the row state, and leaves the result slot empty so the call appears once.
 */

import type { Theme, ThemeColor, ToolRenderers } from "@earendil-works/pi-coding-agent";
import { type Component, Container, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import {
  type CardState,
  type FrameSection,
  frameContentWidth,
  renderFrame,
  stateBg,
} from "./frame.ts";
import { renderStatusLine, type StatusIcon, type StatusLineOptions } from "./status-line.ts";
import { cardGlyphEpoch } from "./symbols.ts";

/** A tool result as the card reads it. */
export interface CardResult {
  content: ReadonlyArray<{ type: string; text?: string }>;
  details: unknown;
  /** The bounded record of the calls a tool made, which a codemode script's result message carries. */
  nestedCalls?: unknown;
}

/** What a card spec gets to build its snapshot from. */
export interface CardInput {
  /** The call's arguments; streamed arguments can be partial, and models send anything, so read them defensively. */
  args: Record<string, unknown>;
  result: CardResult | undefined;
  phase: CardState;
  isPartial: boolean;
  isError: boolean;
  expanded: boolean;
  executionStarted: boolean;
  argsComplete: boolean;
  /** Live while the call runs, final once it settles; undefined before it starts. */
  elapsedMs: number | undefined;
  cwd: string;
  /** Id of this tool call; nested calls of a codemode script are keyed by it. */
  toolCallId: string;
  /** Current spinner frame while the call runs, for cards that animate rows of their own. */
  spinnerFrame: number | undefined;
  /** The configured expand key with its description, styled, such as `ctrl+o to expand`. */
  expandHint: string;
  /** Width for body lines inside the card. */
  contentWidth: number;
  /** Width for body rows of an inline card. */
  inlineWidth: number;
  theme: Theme;
}

/** What a card draws. */
export interface CardSnapshot {
  /** `framed` draws the rounded frame; `inline` draws the header with the body under it. */
  variant: "framed" | "inline";
  status: Omit<StatusLineOptions, "icon" | "spinnerFrame"> & { icon?: StatusIcon | undefined };
  headerMeta?: string | undefined;
  footerMeta?: string | undefined;
  sections?: FrameSection[] | undefined;
  /** Overrides the state derived from the call's lifecycle, as for a warning. */
  state?: CardState | undefined;
  borderColor?: ThemeColor | undefined;
}

/** Builds a card for one tool. */
export type CardBuilder = (input: CardInput) => CardSnapshot;

/** Lifecycle flags the last render pass reported. */
interface View {
  isPartial: boolean;
  isError: boolean;
  expanded: boolean;
  executionStarted: boolean;
  argsComplete: boolean;
  durationMs: number | undefined;
  cwd: string;
  toolCallId: string;
  outputPad: number;
  args: unknown;
  expandHint: string;
}

/** Row state shared by renderCall and renderResult through the render context. */
interface RowState {
  view?: View | undefined;
  result?: CardResult | undefined;
  startedAt?: number | undefined;
  endedAt?: number | undefined;
  interval?: ReturnType<typeof setInterval> | undefined;
  lastRenderAt?: number | undefined;
  invalidate?: (() => void) | undefined;
  version?: number | undefined;
}

type RenderCall = NonNullable<ToolRenderers["renderCall"]>;
type RenderResult = NonNullable<ToolRenderers["renderResult"]>;
type Context = Parameters<RenderCall>[2];

/** Spinner frame period, and how often a running card redraws. */
export const TICK_MS = 100;
// A row that has not been drawn for this long is gone from the transcript, so its timer stops.
const STALE_MS = 5_000;

const renderResult: RenderResult = (result, _options, _theme, context) => {
  const state = rowState(context);
  state.result = {
    content: result.content,
    details: result.details,
    nestedCalls: (result as { nestedCalls?: unknown }).nestedCalls,
  };
  state.view = viewOf(context);
  state.version = (state.version ?? 0) + 1;
  // The card drawn by renderCall shows the result, so this slot stays empty.
  return context.lastComponent instanceof Container ? context.lastComponent : new Container();
};

/** Renderers that draw every call of one tool as a card. */
export function createCardRenderers(build: CardBuilder): ToolRenderers {
  const renderCall: RenderCall = (_args, theme, context) => {
    const state = rowState(context);
    state.view = viewOf(context);
    state.invalidate = context.invalidate;
    state.version = (state.version ?? 0) + 1;
    tick(state, context);
    return context.lastComponent instanceof Card
      ? context.lastComponent
      : new Card(state, build, theme);
  };
  return { renderShell: "self", renderCall, renderResult };
}

function rowState(context: Context): RowState {
  return context.state as RowState;
}

function viewOf(context: Context): View {
  return {
    isPartial: context.isPartial,
    isError: context.isError,
    expanded: context.expanded,
    executionStarted: context.executionStarted,
    argsComplete: context.argsComplete,
    durationMs: context.durationMs,
    cwd: context.cwd,
    toolCallId: context.toolCallId,
    outputPad: context.outputPad,
    args: context.args,
    expandHint: context.keyHint("app.tools.expand", "to expand"),
  };
}

/** Starts the row's clock and redraw timer while the call runs, and stops both once it settles. */
function tick(state: RowState, context: Context): void {
  const now = Date.now();
  // A row first drawn settled, as after a reload, has no clock of its own: its time comes from the result.
  if (context.executionStarted && context.isPartial) state.startedAt ??= now;
  const running = context.executionStarted && context.isPartial && !context.isError;
  if (running) {
    if (!state.interval) {
      state.lastRenderAt = now;
      state.interval = setInterval(() => {
        if (Date.now() - (state.lastRenderAt ?? 0) > STALE_MS) stopTimer(state);
        else state.invalidate?.();
      }, TICK_MS);
      state.interval.unref?.();
    }
    return;
  }
  if (state.startedAt !== undefined && !context.isPartial) state.endedAt ??= now;
  stopTimer(state);
}

function stopTimer(state: RowState): void {
  if (!state.interval) return;
  clearInterval(state.interval);
  state.interval = undefined;
}

function phaseOf(view: View, result: CardResult | undefined): CardState {
  if (view.isError) return "error";
  if (result && !view.isPartial) return "success";
  return view.executionStarted || result ? "running" : "pending";
}

function elapsedOf(view: View, state: RowState): number | undefined {
  if (!view.isPartial && view.durationMs !== undefined) return view.durationMs;
  if (state.startedAt === undefined) return undefined;
  return (state.endedAt ?? Date.now()) - state.startedAt;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const DEFAULT_ICON: Record<CardState, StatusIcon> = {
  pending: "pending",
  running: "running",
  success: "success",
  warning: "warning",
  error: "error",
};

/**
 * The card itself. It reads the row state when drawn, so the result that renderResult stores after it is built shows
 * up, and a new spinner frame or width redraws it while a settled card keeps its cached lines.
 */
class Card implements Component {
  private readonly state: RowState;
  private readonly build: CardBuilder;
  private readonly theme: Theme;
  private cacheKey = "";
  private cache: string[] = [];

  constructor(state: RowState, build: CardBuilder, theme: Theme) {
    this.state = state;
    this.build = build;
    this.theme = theme;
  }

  invalidate(): void {
    this.cacheKey = "";
  }

  render(width: number): string[] {
    const { state } = this;
    state.lastRenderAt = Date.now();
    const view = state.view;
    if (!view) return [];
    const phase = phaseOf(view, state.result);
    const running = phase === "running" && state.interval !== undefined;
    const frame = running ? Math.floor(Date.now() / TICK_MS) : 0;
    const key = `${width}:${state.version}:${frame}:${cardGlyphEpoch()}`;
    if (key === this.cacheKey) return this.cache;

    const pad = Math.max(0, Math.min(view.outputPad, Math.floor((width - 1) / 2)));
    const inner = Math.max(1, width - pad * 2);
    const input: CardInput = {
      args: isRecord(view.args) ? view.args : {},
      result: state.result,
      phase,
      isPartial: view.isPartial,
      isError: view.isError,
      expanded: view.expanded,
      executionStarted: view.executionStarted,
      argsComplete: view.argsComplete,
      elapsedMs: elapsedOf(view, state),
      cwd: view.cwd,
      toolCallId: view.toolCallId,
      spinnerFrame: running ? frame : undefined,
      expandHint: view.expandHint,
      contentWidth: frameContentWidth(inner),
      inlineWidth: inner,
      theme: this.theme,
    };
    const snapshot = this.build(input);
    const cardState = snapshot.state ?? phase;
    const icon = snapshot.status.icon ?? DEFAULT_ICON[cardState];
    const header = renderStatusLine(
      { ...snapshot.status, icon, spinnerFrame: running ? frame : undefined },
      this.theme,
    );
    const lines =
      snapshot.variant === "framed"
        ? renderFrame(
            {
              width: inner,
              header,
              headerMeta: snapshot.headerMeta,
              footerMeta: snapshot.footerMeta,
              state: cardState,
              sections: snapshot.sections,
              applyBg: true,
              borderColor: snapshot.borderColor,
            },
            this.theme,
          )
        : this.inline(header, snapshot, cardState, inner);
    const margin = " ".repeat(pad);
    this.cache = lines.map((line) => `${margin}${line}${margin}`);
    this.cacheKey = key;
    return this.cache;
  }

  private inline(
    header: string,
    snapshot: CardSnapshot,
    state: CardState,
    width: number,
  ): string[] {
    const rows = [snapshot.headerMeta ? `${header} ${snapshot.headerMeta}` : header];
    for (const section of snapshot.sections ?? []) {
      if (section.label) rows.push(this.theme.fg("dim", section.label));
      rows.push(...section.lines.flatMap((line) => line.split("\n")));
    }
    if (snapshot.footerMeta) rows.push(snapshot.footerMeta);
    const bg = this.theme.getBgAnsi(stateBg(state));
    return rows
      .flatMap((row) => wrapTextWithAnsi(row.replace(/\t/g, "   ").trimEnd(), width))
      .map((row) => {
        const padded = `${row}${" ".repeat(Math.max(0, width - visibleWidth(row)))}`;
        return `${bg}${padded.replace(/\x1b\[(?:0|49)?m/g, (reset) => `${reset}${bg}`)}\x1b[49m`;
      });
  }
}
