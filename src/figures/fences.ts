/**
 * Splits an assistant text block into Markdown runs and the fenced code blocks between them. Every language comes
 * back as a fence; the planner decides which ones become Figures. A fence whose closing line has not arrived is a
 * fence too, marked unclosed: a fence that is still streaming draws as code, and nothing inside it is lifted out.
 */

export type Block =
  | { readonly kind: "markdown"; readonly text: string }
  | {
      readonly kind: "fence";
      readonly closed: boolean;
      readonly info: string;
      readonly source: string;
      readonly fence: string;
    };

interface Fence {
  readonly character: string;
  readonly length: number;
  readonly info: string;
}

// The language is the first word of the info string; the words after it (`svg title="x"`) are allowed and ignored.
// A trailing `\r` is allowed, so a reply with CRLF line ends splits the same way.
const OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
const CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t\r]*$/;

function opening(line: string | undefined): Fence | undefined {
  const match = line === undefined ? null : OPEN.exec(line);
  const fence = match?.[1];
  if (fence === undefined) return undefined;
  return { character: fence[0] ?? "`", length: fence.length, info: match?.[2] ?? "" };
}

/** The index of the line that closes the fence opened before `from`, or -1. */
function closing(lines: readonly string[], from: number, open: Fence): number {
  for (let index = from; index < lines.length; index++) {
    const match = CLOSE.exec(lines[index] ?? "");
    const fence = match?.[1];
    if (fence === undefined || (fence[0] ?? "") !== open.character || fence.length < open.length)
      continue;
    return index;
  }
  return -1;
}

export function splitFences(text: string): readonly Block[] {
  const lines = text.split("\n");
  const blocks: Block[] = [];
  let run: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const open = opening(lines[index]);
    if (open === undefined) {
      run.push(lines[index] ?? "");
      continue;
    }
    const end = closing(lines, index + 1, open);
    if (end < 0) {
      // Unfinished: it, and everything after it, stays exactly as pi draws it.
      if (run.length > 0) blocks.push({ kind: "markdown", text: run.join("\n") });
      run = [];
      blocks.push({
        kind: "fence",
        closed: false,
        info: open.info,
        source: lines.slice(index + 1).join("\n"),
        fence: lines.slice(index).join("\n"),
      });
      break;
    }
    if (run.length > 0) blocks.push({ kind: "markdown", text: run.join("\n") });
    run = [];
    blocks.push({
      kind: "fence",
      closed: true,
      info: open.info,
      source: lines.slice(index + 1, end).join("\n"),
      fence: lines.slice(index, end + 1).join("\n"),
    });
    index = end;
  }
  if (run.length > 0) blocks.push({ kind: "markdown", text: run.join("\n") });
  return blocks;
}
