// Codemode card: the script's title in the top border, one row per nested tool call, the output, and the run's
// totals in the bottom border.

import { highlightCode, renderDiff } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import type { CardBuilder, CardInput } from "../card.ts";
import { isRecord } from "../format.ts";
import type { FrameSection } from "../frame.ts";
import { formatDuration, plural } from "../format.ts";
import { formatOutputPane, type PaneEdge } from "../output-pane.ts";
import { MARKS, SPINNER_FRAMES, STATUS_GLYPHS, TEXT, TREE } from "../symbols.ts";
import { type ChangeLog, type FileChange, mergeChanges } from "./changes.ts";
import type { LiveCalls } from "./live.ts";
import {
  formatActionTime,
  parseScriptOutput,
  scriptTitle,
  shortenPath,
  summarizeCall,
} from "./summarize.ts";

/** Actions a collapsed card lists; edits and failures stay in view beyond it. */
const ACTION_PREVIEW_COUNT = 8;
/** Changed lines of all diffs together that a collapsed card shows. */
const DIFF_PREVIEW_LINES = 8;
/** Output rows, after wrapping, that a collapsed card shows. */
const OUTPUT_PREVIEW_LINES = 3;
/** Script lines shown while it streams in. */
const STREAMING_SCRIPT_LINES = 8;
/** Script lines a finished script shows when it called no tools. */
const SCRIPT_PREVIEW_LINES = 3;

/** The part of a nested-call record this card reads, from the finished call's tool result message. */
interface NestedCallRecord {
  id: string;
  name: string;
  /** Omitted when the call's arguments were over pi's size limit. */
  arguments?: Record<string, unknown> | undefined;
  status: "ok" | "error" | "unfinished";
  durationMs?: number | undefined;
  error?: string | undefined;
}

/** The bounded record pi keeps of the calls a tool made. */
interface NestedCalls {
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
  change?: FileChange | undefined;
}

/** A call, or a run of calls that edited one file. */
interface ActionGroup {
  actions: Action[];
  change?: FileChange | undefined;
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

/**
 * The nested-call record a finished call's tool result message carries, if any. Only a chat built from session
 * history passes that message; a live run's result has no record, and its card draws the live rows.
 */
function recordOf(input: CardInput): NestedCalls | undefined {
  const record = input.result?.nestedCalls as NestedCalls | undefined;
  return record !== undefined && Array.isArray(record.calls) ? record : undefined;
}

/** Draws a codemode script. */
export function createCodemodeCard(live: LiveCalls, changes: ChangeLog): CardBuilder {
  return (input) => {
    const code = typeof input.args.code === "string" ? input.args.code : "";
    const status = { title: "Codemode", description: scriptTitle(code) };
    if (!input.result && !input.executionStarted && input.isPartial) {
      return streamingCard(input, code, status);
    }
    return runCard(input, code, status, live, changes);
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
  changes: ChangeLog,
): ReturnType<CardBuilder> {
  const { theme, expanded } = input;
  const record = recordOf(input);
  const actions = record !== undefined ? fromRecord(record) : runningActions(input, live);
  const output = input.result ? parseScriptOutput(input.result.content) : undefined;
  const groups = groupActions(actions, changes.of(input.toolCallId));
  const rows = groups.map((group) =>
    group.change !== undefined
      ? changeRow(group, group.change, theme, input.cwd)
      : actionRow(group.actions[0] as Action, input),
  );
  addDiffs(rows, expanded, theme, input.expandHint);

  const oldest = rows.length - ACTION_PREVIEW_COUNT;
  const shown = expanded ? rows : rows.filter((row, index) => row.pinned || index >= oldest);

  const sections: FrameSection[] = [];
  if (expanded && code.trim()) {
    sections.push({ label: theme.fg("dim", "Script"), lines: highlightScript(code) });
  }
  if (shown.length > 0) {
    const lines = actionLines(shown, rows.length - shown.length, input);
    if (record !== undefined && !record.complete) {
      lines.push(
        theme.fg("dim", `${TEXT.ellipsis} incomplete record: some calls or arguments are missing`),
      );
    }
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
    if (output?.text) {
      const details = input.result.details as { fullOutputPath?: unknown } | undefined;
      const full = typeof details?.fullOutputPath === "string" ? details.fullOutputPath : undefined;
      sections.push(outputSection(output.text.split("\n"), 0, input, "head", full));
    }
  } else if (input.executionStarted) {
    // While the script runs, the output it printed so far, following the tail like omp's eval cells.
    const printed = live.output(input.toolCallId);
    if (printed) {
      sections.push(outputSection(printed.lines, printed.omitted, input, "tail", undefined));
    }
  }

  const changeList = groups.flatMap((group) => (group.change === undefined ? [] : [group.change]));
  const failed = actions.filter((action) => action.status === "error").length;
  const durationMs = input.elapsedMs ?? (input.isPartial ? undefined : output?.wallTimeMs);
  return {
    variant: "framed",
    status,
    footerMeta: footer(actions, changeList, durationMs, input.isPartial, theme),
    sections: sections.length > 0 ? sections : [{ lines: [] }],
    state: !input.isPartial && !input.isError && failed > 0 ? "warning" : undefined,
  };
}

/**
 * The script's output as a labeled section; a collapsed card shows the rows at `edge`. `omitted` counts the earlier
 * lines that are not in `lines`.
 */
function outputSection(
  lines: readonly string[],
  omitted: number,
  input: CardInput,
  edge: PaneEdge,
  fullOutputPath: string | undefined,
): FrameSection {
  const { theme, expanded } = input;
  const color = input.isError ? "error" : "toolOutput";
  const styled = lines.map((line) => theme.fg(color, line.replace(/\t/g, "   ")));
  // Script output is often one long JSON line, so the preview counts wrapped rows.
  const wrapped = expanded
    ? styled
    : styled.flatMap((line) => wrapTextWithAnsi(line, input.contentWidth));
  const pane = formatOutputPane(
    {
      lines: wrapped,
      expanded,
      collapsedMaxLines: OUTPUT_PREVIEW_LINES,
      edge,
      omitted,
      expandHint: input.expandHint,
    },
    theme,
  );
  return {
    label: theme.fg("dim", "Output"),
    lines:
      fullOutputPath === undefined
        ? pane.lines
        : [...pane.lines, theme.fg("muted", `Full output: ${fullOutputPath}`)],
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

/** Folds the edits a script makes to one file in a row, which are one change to whoever reads them. */
function groupActions(
  actions: Action[],
  changes: ReadonlyMap<string, FileChange> | undefined,
): ActionGroup[] {
  const groups: ActionGroup[] = [];
  for (const action of actions) {
    const change = changes?.get(action.id);
    const last = groups.at(-1);
    if (change !== undefined && last?.change?.path === change.path) {
      last.actions.push(action);
      last.change = mergeChanges(last.change, change);
    } else {
      groups.push({ actions: [action], change });
    }
  }
  return groups;
}

function lineCounts(added: number, removed: number, theme: CardInput["theme"]): string {
  return [
    added > 0 ? theme.fg("toolDiffAdded", `+${added}`) : "",
    removed > 0 ? theme.fg("toolDiffRemoved", `${TEXT.minus}${removed}`) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function changeRow(
  group: ActionGroup,
  change: FileChange,
  theme: CardInput["theme"],
  cwd: string,
): ActionRow {
  const counts = lineCounts(change.added, change.removed, theme);
  const parts = [
    `${theme.fg("success", MARKS.edit)} ${theme.fg("toolTitle", shortenPath(change.path, cwd))}`,
    change.written === undefined
      ? counts
      : theme.fg("muted", `wrote ${change.written} ${change.written === 1 ? "line" : "lines"}`),
    group.actions.length > 1
      ? theme.fg(
          "muted",
          `${group.actions.length} ${group.actions.length === 1 ? "edit" : "edits"}`,
        )
      : "",
  ];
  const durationMs = group.actions.reduce((sum, action) => sum + (action.durationMs ?? 0), 0);
  return {
    left: parts.filter(Boolean).join(" "),
    right: theme.fg("dim", formatActionTime(durationMs)),
    below: [],
    pinned: true,
    change,
  };
}

/** Adds each change's diff under its row: all of it when expanded, else the changed lines that fit. */
function addDiffs(
  rows: ActionRow[],
  expanded: boolean,
  theme: CardInput["theme"],
  expandHint: string,
): void {
  let budget = DIFF_PREVIEW_LINES;
  for (const row of rows) {
    const change = row.change;
    if (!change?.diff || (!expanded && budget === 0)) continue;
    const lines = change.diff.split("\n");
    const changed = expanded ? lines : lines.filter((line) => line[0] === "+" || line[0] === "-");
    const shown = expanded ? changed : changed.slice(0, budget);
    if (!expanded) budget -= shown.length;
    row.below.push(...renderDiff(shown.join("\n")).split("\n"));
    const hidden = changed.length - shown.length;
    if (hidden > 0) {
      row.below.push(
        `${theme.fg("dim", `${TEXT.ellipsis} ${hidden} more ${hidden === 1 ? "line" : "lines"} (`)}${expandHint}${theme.fg("dim", ")")}`,
      );
    }
    if (expanded && change.truncated) {
      row.below.push(theme.fg("muted", `${TEXT.ellipsis} diff cut short`));
    }
  }
}

function changeSummary(changes: FileChange[], theme: CardInput["theme"]): string {
  const files = new Set(changes.map((change) => change.path)).size;
  if (files === 0) return "";
  const added = changes.reduce((sum, change) => sum + change.added, 0);
  const removed = changes.reduce((sum, change) => sum + change.removed, 0);
  const counts = lineCounts(added, removed, theme);
  return `${theme.fg("dim", plural(files, "file"))}${counts ? ` ${counts}` : ""}`;
}

/** The run's totals for the bottom border: actions, files changed, failures and time. */
function footer(
  actions: Action[],
  changes: FileChange[],
  durationMs: number | undefined,
  isPartial: boolean,
  theme: CardInput["theme"],
): string | undefined {
  const finished = actions.filter((action) => action.status !== "running").length;
  const failed = actions.filter((action) => action.status === "error").length;
  const dim = (text: string) => (text ? theme.fg("dim", text) : "");
  const parts = [
    dim(
      isPartial
        ? actions.length > 0
          ? `${finished} of ${plural(actions.length, "action")} done`
          : ""
        : actions.length > 0
          ? plural(actions.length, "action")
          : "",
    ),
    changeSummary(changes, theme),
    failed > 0 ? theme.fg("error", `${failed} failed`) : "",
    dim(durationMs === undefined ? "" : formatDuration(durationMs)),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(theme.fg("dim", TEXT.sep)) : undefined;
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
