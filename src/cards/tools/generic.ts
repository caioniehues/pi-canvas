// Card for a tool without a card of its own, such as an MCP tool: the arguments inline in the top border, and the
// result as a JSON tree or a short preview.

import { truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import type { CardBuilder } from "../card.ts";
import type { FrameSection } from "../frame.ts";
import {
  formatArgsInline,
  JSON_TREE_COLLAPSED,
  JSON_TREE_EXPANDED,
  type JsonTree,
  renderJsonTree,
} from "../json-tree.ts";
import { formatOutputPane } from "../output-pane.ts";
import { TEXT } from "../symbols.ts";
import { lines, resultText } from "./common.ts";

/** Output rows a collapsed generic card shows. */
export const GENERIC_PREVIEW_LINES = 4;

// Parsing a huge payload only to cut its tree to a few rows would stall the UI.
const JSON_TREE_MAX_CHARS = 64 * 1024;
// Integers this long may not survive a round trip through a double, so they keep the raw view.
const UNSAFE_INTEGER = /(?<![\w.])-?\d{16,}(?![\w.])/;

/** `mcp__perplexity__search` reads as `perplexity › search`; every other tool keeps its name. */
export function displayName(toolName: string): string {
  const [prefix, server, ...tool] = toolName.split("__");
  return prefix === "mcp" && server && tool.length > 0
    ? `${server}${TEXT.chevron}${tool.join("__")}`
    : toolName;
}

/** The result as JSON when it can be drawn as a tree without losing anything the raw text shows. */
export function parseTreeJson(text: string): unknown {
  const trimmed = text.trim();
  if (
    !(trimmed.startsWith("{") || trimmed.startsWith("[")) ||
    trimmed.length > JSON_TREE_MAX_CHARS ||
    UNSAFE_INTEGER.test(trimmed)
  ) {
    return undefined;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

/** Builds the generic card for one tool. */
export function createGenericCard(toolName: string): CardBuilder {
  const title = displayName(toolName);
  return (input) => {
    const { theme } = input;
    const hasArgs = Object.keys(input.args).length > 0;
    const sections: FrameSection[] = [];

    if (input.expanded && hasArgs) {
      const args = renderJsonTree(input.args, theme, JSON_TREE_EXPANDED);
      const rows = treeRows(args, input.contentWidth);
      if (args.truncated) rows.push(theme.fg("dim", TEXT.ellipsis));
      sections.push({ label: theme.fg("dim", "Args"), lines: rows });
    }

    const text = resultText(input.result);
    if (text !== undefined && !(input.isPartial && text.trim() === "")) {
      const output = text.trimEnd();
      const parsed = input.isError ? undefined : parseTreeJson(output);
      const bounds = input.expanded ? JSON_TREE_EXPANDED : JSON_TREE_COLLAPSED;
      const tree = parsed === undefined ? undefined : renderJsonTree(parsed, theme, bounds);
      let rows: string[];
      if (!output) {
        rows = [theme.fg("dim", "(no output)")];
      } else if (tree && tree.lines.length > 0 && !(input.expanded && tree.truncated)) {
        // An expanded tree that hit a bound would show less than the raw text, so expanding falls through to it.
        rows = treeRows(tree, input.contentWidth);
        if (tree.truncated) {
          rows.push(
            `${theme.fg("dim", `${TEXT.ellipsis} (`)}${input.expandHint}${theme.fg("dim", ")")}`,
          );
        }
      } else {
        rows = formatOutputPane(
          {
            lines: previewRows(output, input.contentWidth),
            expanded: input.expanded,
            collapsedMaxLines: GENERIC_PREVIEW_LINES,
            styleLine: (line) => theme.fg(input.isError ? "error" : "toolOutput", line),
            expandHint: input.expandHint,
          },
          theme,
        ).lines;
      }
      sections.push({
        label: input.expanded && hasArgs ? theme.fg("dim", "Output") : undefined,
        lines: rows,
      });
    }

    return {
      variant: "framed",
      status: { title },
      headerMeta:
        !input.expanded && hasArgs
          ? theme.fg("dim", formatArgsInline(input.args, Math.max(20, input.contentWidth - 3)))
          : undefined,
      sections,
    };
  };
}

/** Tree rows cut to the body width, because a wrapped tree row would restart left of its gutter. */
function treeRows(tree: JsonTree, width: number): string[] {
  return tree.lines.map((row) => truncateToWidth(row, width, TEXT.ellipsis));
}

/**
 * Text rows wrapped to the body width first, so a four-row preview caps what the user sees; a long single-line result
 * would otherwise wrap into many rows after the cap.
 */
function previewRows(text: string, width: number): string[] {
  return lines(text).flatMap((line) =>
    wrapTextWithAnsi(line.replace(/\t/g, "   ").trimEnd(), width),
  );
}
