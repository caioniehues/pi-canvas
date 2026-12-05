// Bash card: the command in the top border, its output following the tail in the body, and wall time, timeout and
// exit code in the bottom border.

import type { CardBuilder } from "../card.ts";
import type { FrameSection } from "../frame.ts";
import { formatDuration } from "../format.ts";
import { formatOutputPane, splitTerminalLines } from "../output-pane.ts";
import { TEXT } from "../symbols.ts";
import { lines, numberArg, resultText, stringArg } from "./common.ts";

/** Output rows a collapsed bash card shows. */
const BASH_PREVIEW_LINES = 10;

/** What pi appends to bash output, parsed. */
interface BashOutcome {
  output: string;
  exitCode: number | undefined;
  /** `timed out`, `aborted` or another one-line status. */
  note: string | undefined;
  /** Where pi saved the full output when it cut it. */
  fullOutputPath: string | undefined;
  truncated: string | undefined;
}

const EXIT = /(?:^|\n\n)Command exited with code (\d+)\s*$/;
const STATUS =
  /(?:^|\n\n)(Command (?:timed out after \d+ seconds[^\n]*|aborted|terminated without an exit code))\s*$/;
const TRUNCATION = /(?:^|\n\n)\[(Showing [^\n]*?)\. Full output: ([^\n\]]+)\]\s*$/;

/** Split pi's bash result into the command's own output and the facts pi appended to it. */
function parseBashOutput(text: string): BashOutcome {
  let output = text;
  let exitCode: number | undefined;
  let note: string | undefined;
  const exit = EXIT.exec(output);
  if (exit) {
    exitCode = Number(exit[1]);
    output = output.slice(0, exit.index);
  } else {
    const status = STATUS.exec(output);
    if (status) {
      note = status[1]?.startsWith("Command timed out")
        ? "timed out"
        : (status[1] ?? "").replace(/^Command /, "");
      output = output.slice(0, status.index);
    }
  }
  let fullOutputPath: string | undefined;
  let truncated: string | undefined;
  const cut = TRUNCATION.exec(output);
  if (cut) {
    truncated = cut[1];
    fullOutputPath = cut[2];
    output = output.slice(0, cut.index);
  }
  return { output, exitCode, note, fullOutputPath, truncated };
}

/** The command's first line, which is what the top border can say; the full command waits for the expanded view. */
function commandLine(command: string): string | undefined {
  const line = command.split("\n")[0]?.trim();
  return line ? line : undefined;
}

/** Draws a bash call. */
export const bashCard: CardBuilder = (input) => {
  const { theme } = input;
  const command = stringArg(input.args, "command") ?? "";
  const timeout = numberArg(input.args, "timeout");
  const text = resultText(input.result);
  const outcome = text === undefined ? undefined : parseBashOutput(text);
  const output = outcome?.output.trimEnd() ?? "";

  const sections: FrameSection[] = [];
  if (input.expanded && command.trim()) {
    sections.push({
      label: theme.fg("dim", "Command"),
      lines: lines(command).map((line) => theme.fg("text", line)),
    });
  }
  if (output) {
    const pane = formatOutputPane(
      {
        lines: splitTerminalLines(output),
        expanded: input.expanded,
        collapsedMaxLines: BASH_PREVIEW_LINES,
        edge: "tail",
        styleLine: (line) => theme.fg(input.isError ? "error" : "toolOutput", line),
        expandHint: input.expandHint,
      },
      theme,
    );
    sections.push({ label: theme.fg("dim", "Output"), lines: pane.lines });
  } else if (outcome && !input.isPartial) {
    sections.push({ lines: [theme.fg("dim", "(no output)")] });
  }
  if (outcome?.truncated) {
    sections.push({
      lines: [theme.fg("warning", `${outcome.truncated}. Full output: ${outcome.fullOutputPath}`)],
    });
  }

  // A pending call has not started, a running one reports the time so far and the timeout it was given, and a
  // finished one always reports all three facts, even when the call set no timeout and pi reported no exit code.
  const facts: string[] = [];
  if (input.phase !== "pending") {
    facts.push(
      `Wall: ${input.elapsedMs === undefined ? TEXT.dash : formatDuration(input.elapsedMs)}`,
      `Timeout: ${timeout === undefined ? "none" : `${timeout}s`}`,
    );
  }
  if (outcome !== undefined && !input.isPartial) {
    // pi appends the exit code to the output only when the command failed, so a result that is not an error
    // exited 0; an abort or a timeout throws before there is any code.
    const exit = outcome.exitCode ?? (input.isError ? undefined : 0);
    facts.push(
      exit === undefined
        ? "Exit: none"
        : exit === 0
          ? `Exit: ${exit}`
          : theme.fg("error", `Exit: ${exit}`),
    );
  }
  if (outcome?.note) {
    facts.push(theme.fg(outcome.note === "aborted" ? "warning" : "error", outcome.note));
  }

  return {
    variant: "framed",
    status: { title: "Bash", description: commandLine(command) },
    footerMeta: facts.length > 0 ? theme.fg("dim", facts.join(TEXT.sep)) : undefined,
    sections: sections.length > 0 ? sections : [{ lines: [] }],
    state: outcome?.note === "aborted" ? "warning" : undefined,
  };
};
