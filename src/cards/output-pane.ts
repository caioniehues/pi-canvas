// Caps tool output to a preview, from the head or the tail, with a marker that says what was left out.

import type { Theme } from "@earendil-works/pi-coding-agent";
import { TEXT } from "./symbols.ts";

/** Which end of the output stays visible when it is capped. */
export type PaneEdge = "head" | "tail";

/** Output to cap and how. */
export interface OutputPaneOptions {
  lines: readonly string[];
  expanded: boolean;
  collapsedMaxLines: number;
  edge?: PaneEdge | undefined;
  /** Earlier lines that are not in `lines`, because the caller kept only the newest ones (tail edge). */
  omitted?: number | undefined;
  styleLine?: ((line: string) => string) | undefined;
  /** The configured expand key, such as `ctrl+o to expand`, from the render context. */
  expandHint: string;
}

/** The rows a pane shows. */
interface OutputPane {
  lines: string[];
}

/** Split terminal output into rows. Text after a bare CR wins, as a progress bar overwrites its line. */
export function splitTerminalLines(text: string): string[] {
  return text.split(/\r?\n/).map((line) => line.slice(line.lastIndexOf("\r") + 1));
}

/** Cap and style output rows. Expanded output is never capped; it only says how many earlier lines are left out. */
export function formatOutputPane(options: OutputPaneOptions, theme: Theme): OutputPane {
  const edge = options.edge ?? "head";
  const styled = options.lines.map((line) => options.styleLine?.(line) ?? line);
  const limit = Math.max(0, options.collapsedMaxLines);
  const omitted = options.omitted ?? 0;
  if (options.expanded && omitted > 0) {
    const noun = omitted === 1 ? "line" : "lines";
    return {
      lines: [theme.fg("dim", `${TEXT.ellipsis} ${omitted} earlier ${noun} left out`), ...styled],
    };
  }
  if (options.expanded || (styled.length <= limit && omitted === 0)) return { lines: styled };

  const total = omitted + styled.length;
  const hidden = total - Math.min(limit, styled.length);
  const shown =
    edge === "tail" ? styled.slice(Math.max(0, styled.length - limit)) : styled.slice(0, limit);
  const label =
    edge === "tail"
      ? `${TEXT.ellipsis} (${hidden} earlier ${hidden === 1 ? "line" : "lines"}, showing ${shown.length} of ${total})`
      : `${TEXT.ellipsis} ${hidden} more ${hidden === 1 ? "line" : "lines"}`;
  const marker = `${theme.fg("dim", `${label} (`)}${options.expandHint}${theme.fg("dim", ")")}`;
  return { lines: edge === "tail" ? [marker, ...shown] : [...shown, marker] };
}
