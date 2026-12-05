// Read card: one line naming the range while it runs, then the lines numbered from the offset, with pi's
// continuation notice in the bottom border.

import type { CardBuilder } from "../card.ts";
import { formatOutputPane } from "../output-pane.ts";
import { wrapHanging } from "../wrap.ts";
import {
  highlightLines,
  lines,
  numberArg,
  pathArg,
  resultText,
  splitNotice,
  stringArg,
} from "./common.ts";

/** Lines a collapsed read card shows. */
const READ_PREVIEW_LINES = 12;

/** `path:10-29` from the path, offset and limit arguments. */
function readTarget(path: string, offset: number | undefined, limit: number | undefined): string {
  if (offset === undefined && limit === undefined) return path;
  const start = Math.max(1, Math.floor(offset ?? 1));
  if (limit === undefined) return `${path}:${start}`;
  return `${path}:${start}-${start + Math.max(1, Math.floor(limit)) - 1}`;
}

/** Draws a read call. */
export const readCard: CardBuilder = (input) => {
  const { theme } = input;
  const offset = numberArg(input.args, "offset");
  const target = readTarget(pathArg(input), offset, numberArg(input.args, "limit"));
  const status = { title: "Read", description: target };
  const text = resultText(input.result);
  if (text === undefined || input.isPartial) return { variant: "inline", status };
  if (input.isError) {
    return {
      variant: "framed",
      status,
      sections: [{ lines: lines(text).map((line) => theme.fg("error", line)) }],
    };
  }

  const { body, notice } = splitNotice(text);
  const rows = lines(body);
  const highlighted = highlightLines(rows.join("\n"), stringArg(input.args, "path"), theme);
  const first = Math.max(1, Math.floor(offset ?? 1));
  const gutter = String(first + rows.length - 1).length;
  const numbered = highlighted.map((line, index) =>
    wrapHanging(
      `${theme.fg("dim", String(first + index).padStart(gutter))} `,
      line,
      input.contentWidth,
    ),
  );
  const pane = formatOutputPane(
    {
      lines: numbered,
      expanded: input.expanded,
      collapsedMaxLines: READ_PREVIEW_LINES,
      expandHint: input.expandHint,
    },
    theme,
  );
  return {
    variant: "framed",
    status,
    footerMeta: notice ? theme.fg("dim", notice) : undefined,
    sections: [{ lines: pane.lines }],
  };
};
