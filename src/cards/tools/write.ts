// Write card: the file, how many lines it gets, and the start of its content, highlighted.

import type { CardBuilder } from "../card.ts";
import { plural } from "../format.ts";
import { formatOutputPane } from "../output-pane.ts";
import { highlightLines, lines, pathArg, resultText, stringArg } from "./common.ts";

/** Content rows a collapsed write card shows. */
const WRITE_PREVIEW_LINES = 10;

/** Draws a write call. */
export const writeCard: CardBuilder = (input) => {
  const { theme } = input;
  const path = pathArg(input);
  const status = { title: "Write", description: path };
  const text = resultText(input.result);
  if (input.isError && text !== undefined) {
    return {
      variant: "framed",
      status,
      sections: [{ lines: lines(text).map((line) => theme.fg("error", line)) }],
    };
  }

  const content = stringArg(input.args, "content") ?? "";
  const rows = content ? lines(content) : [];
  const preview =
    rows.length > 0
      ? highlightLines(rows.join("\n"), stringArg(input.args, "path"), theme)
      : [theme.fg("dim", "(empty)")];
  const pane = formatOutputPane(
    {
      lines: preview,
      expanded: input.expanded,
      collapsedMaxLines: WRITE_PREVIEW_LINES,
      expandHint: input.expandHint,
    },
    theme,
  );
  return {
    variant: "framed",
    status,
    headerMeta: rows.length > 0 ? theme.fg("dim", plural(rows.length, "line")) : undefined,
    sections: [{ lines: pane.lines }],
  };
};
