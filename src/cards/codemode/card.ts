// Codemode card: the script's title in the top border, one row per nested tool call, the output, and the run's
// totals in the bottom border.

import { highlightCode } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import type { CardBuilder, CardInput } from "../card.ts";
import type { FrameSection } from "../frame.ts";
import { formatOutputPane } from "../output-pane.ts";
import { MARKS, SPINNER_FRAMES, STATUS_GLYPHS, TEXT, TREE } from "../symbols.ts";
import type { LiveCalls } from "./live.ts";
import { formatActionTime, parseScriptOutput, scriptTitle, summarizeCall } from "./summarize.ts";

/** Actions a collapsed card lists; failures stay in view beyond it. */
export const ACTION_PREVIEW_COUNT = 8;
/** Output rows, after wrapping, that a collapsed card shows. */
export const OUTPUT_PREVIEW_LINES = 3;
/** Script lines shown while it streams in. */
export const STREAMING_SCRIPT_LINES = 8;
/** Script lines a finished script shows when it called no tools. */
export const SCRIPT_PREVIEW_LINES = 3;

/** The part of a nested-call record this card reads, from the finished call's tool result message. */
export interface NestedCallRecord {
  id: string;
  name: string;
  /** Omitted when the call's arguments were over pi's size limit. */
  arguments?: Record<string, unknown> | undefined;
  argumentsBytes?: number | undefined;
  status: "ok" | "error" | "unfinished";
  durationMs?: number | undefined;
  error?: string | undefined;
}

/** The bounded record pi keeps of the calls a tool made. */
export interface NestedCalls {
  calls: NestedCallRecord[];
  /** False when calls were dropped or their arguments omitted. */
  complete: boolean;
}

/** One drawn action: its row, the time on the right, and the lines under it. */
interface ActionRow {
  left: string;
  right: string;
  below: string[];
  /** Shown even when the action is too old for the preview. */
  pinned: boolean;
}

/** A call as either source reports it. */
interface Action {
  id: string;
  name: string;
  args: Record<string, unknown> | undefined;
  status: "running" | "ok" | "error" | "unfinished";
  durationMs: number | undefined;
  error: string | undefined;
  tail: string | undefined;
  startedAt: number | undefined;
}

/** The nested-call record a finished call's tool result message carries, if any. */
export function recordOf(input: CardInput): NestedCalls | undefined {
  const record = input.result?.nestedCalls as NestedCalls | undefined;
  return record !== undefined && Array.isArray(record.calls) ? record : undefined;
}

/** Draws a codemode script. */
export function createCodemodeCard(live: LiveCalls): CardBuilder {
  return (input) => {
    const code = typeof input.args.code === "string" ? input.args.code : "";
    const status = { title: "Codemode", description: scriptTitle(code) };
    if (!input.result && !input.executionStarted && input.isPartial) {
      return streamingCard(input, code, status);
    }
    return runCard(input, code, status, live);
  };
}

/** While the model writes the script: its last lines, following the tail like omp's eval cells. */
function streamingCard(
  input: CardInput,
  code: string,
  status: { title: string; description: string | undefined },
): ReturnType<CardBuilder> {
  const rows = highlightScript(code);
  const pane = formatOutputPane(
    {
      lines: rows,
      expanded: input.expanded,
      collapsedMaxLines: STREAMING_SCRIPT_LINES,
      edge: "tail",
      expandHint: input.expandHint,
    },
    input.theme,
  );
  const count = code ? code.split("\n").length : 0;
  return {
    variant: "framed",
    status,
    footerMeta:
      count > 0 ? input.theme.fg("dim", `${count} ${count === 1 ? "line" : "lines"}`) : undefined,
    sections: [{ lines: code ? pane.lines : [] }],
  };
}

function runCard(
  input: CardInput,
  code: string,
  status: { title: string; description: string | undefined },
  live: LiveCalls,
): ReturnType<CardBuilder> {
  const { theme, expanded } = input;
  const record = recordOf(input);
  const actions = record !== undefined ? fromRecord(record) : runningActions(input, live);
  const rows = actions.map((action) => actionRow(action, input));

  const oldest = rows.length - ACTION_PREVIEW_COUNT;
  const shown = expanded ? rows : rows.filter((row, index) => row.pinned || index >= oldest);

  const sections: FrameSection[] = [];
  if (expanded && code.trim()) {
    sections.push({ label: theme.fg("dim", "Script"), lines: highlightScript(code) });
  }
  if (shown.length > 0) {
    const lines = actionLines(shown, rows.length - shown.length, input);
    sections.push(expanded ? { label: theme.fg("dim", "Actions"), lines } : { lines });
  } else if (!expanded && code.trim()) {
    // A script that called no tools has no actions to show, so its code is all there is to say about it.
    const pane = formatOutputPane(
      {
        lines: highlightScript(code),
        expanded: false,
        collapsedMaxLines: SCRIPT_PREVIEW_LINES,
        expandHint: input.expandHint,
      },
      theme,
    );
    sections.push({ lines: pane.lines });
  }
  if (!input.isPartial && input.result) {
    const output = parseScriptOutput(input.result.content);
    if (output.text) {
      const color = input.isError ? "error" : "toolOutput";
      const styled = output.text
        .replace(/\t/g, "   ")
        .split("\n")
        .map((line) => theme.fg(color, line));
      // Script output is often one long JSON line, so the preview counts wrapped rows.
      const wrapped = expanded
        ? styled
        : styled.flatMap((line) => wrapTextWithAnsi(line, input.contentWidth));
      const pane = formatOutputPane(
        {
          lines: wrapped,
          expanded,
          collapsedMaxLines: OUTPUT_PREVIEW_LINES,
          expandHint: input.expandHint,
        },
        theme,
      );
      sections.push({ label: theme.fg("dim", "Output"), lines: pane.lines });
    }
  }

  return {
    variant: "framed",
    status,
    sections: sections.length > 0 ? sections : [{ lines: [] }],
  };
}

function highlightScript(code: string): string[] {
  const clean = code.replace(/\r/g, "").replace(/\t/g, "   ").trimEnd();
  if (!clean) return [];
  try {
    return highlightCode(clean, "javascript");
  } catch {
    return clean.split("\n");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fromRecord(record: NestedCalls): Action[] {
  return record.calls.map((call) => ({
    id: call.id,
    name: call.name,
    args: isRecord(call.arguments) ? call.arguments : undefined,
    status: call.status,
    durationMs: call.durationMs,
    error: call.error,
    tail: undefined,
    startedAt: undefined,
  }));
}

function runningActions(input: CardInput, live: LiveCalls): Action[] {
  return live.list(input.toolCallId).map((call) => ({
    id: call.id,
    name: call.name,
    args: isRecord(call.args) ? call.args : undefined,
    status: call.status,
    durationMs: call.durationMs,
    error: call.error,
    tail: call.tail,
    startedAt: call.startedAt,
  }));
}

function actionRow(action: Action, input: CardInput): ActionRow {
  const { theme } = input;
  const icon =
    action.status === "running"
      ? theme.fg("accent", SPINNER_FRAMES[(input.spinnerFrame ?? 0) % SPINNER_FRAMES.length] ?? "")
      : action.status === "error"
        ? theme.fg("error", STATUS_GLYPHS.error)
        : action.status === "unfinished"
          ? theme.fg("muted", MARKS.cancelled)
          : theme.fg("success", STATUS_GLYPHS.success);
  const summary = summarizeCall(action.name, action.args, input.cwd);
  let left = `${icon} ${theme.fg("toolTitle", summary.label)}`;
  if (summary.detail) left += ` ${theme.fg("toolOutput", summary.detail)}`;
  if (summary.where) left += ` ${theme.fg("dim", `in ${summary.where}`)}`;

  const durationMs =
    action.durationMs ??
    (action.status === "running" && action.startedAt !== undefined
      ? Date.now() - action.startedAt
      : undefined);
  const below: string[] = [];
  if (action.tail) below.push(theme.fg("dim", action.tail));
  if (action.error) {
    const lines = action.error.split("\n");
    for (const line of input.expanded ? lines : lines.slice(0, 1)) {
      below.push(theme.fg("error", line));
    }
  }
  return {
    left,
    right: durationMs === undefined ? "" : theme.fg("dim", formatActionTime(durationMs)),
    below,
    pinned: action.status === "error",
  };
}

/** The actions as a tree, each row with its time aligned right, cut to the width while collapsed. */
function actionLines(rows: ActionRow[], earlier: number, input: CardInput): string[] {
  const { theme, contentWidth, expanded } = input;
  const lines: string[] = [];
  if (earlier > 0) {
    const count = `${earlier} earlier ${earlier === 1 ? "action" : "actions"}`;
    lines.push(`${theme.fg("dim", TREE.branch)} ${theme.fg("dim", `${TEXT.ellipsis} ${count}`)}`);
  }
  rows.forEach((row, index) => {
    const last = index === rows.length - 1;
    const branch = theme.fg("dim", last ? TREE.last : TREE.branch);
    const indent = last ? "   " : `${theme.fg("dim", TREE.vertical)}  `;
    const room = contentWidth - 3;
    const rightWidth = visibleWidth(row.right);
    if (expanded) {
      const wrapped = wrapTextWithAnsi(`${row.left} ${row.right}`.trimEnd(), room);
      lines.push(
        `${branch} ${wrapped[0] ?? ""}`,
        ...wrapped.slice(1).map((line) => `${indent}${line}`),
      );
      for (const below of row.below) {
        lines.push(...wrapTextWithAnsi(below, room).map((line) => `${indent}${line}`));
      }
      return;
    }
    const left = truncateToWidth(row.left, Math.max(1, room - rightWidth - 1), TEXT.ellipsis);
    const gap = " ".repeat(Math.max(1, room - visibleWidth(left) - rightWidth));
    lines.push(`${branch} ${left}${gap}${row.right}`);
    for (const below of row.below) {
      lines.push(`${indent}${truncateToWidth(below, room, TEXT.ellipsis)}`);
    }
  });
  return lines;
}
