/**
 * Splits an assistant text block into Markdown runs and the closed `svg` and `chart` fences between them. A fence
 * without its closing line stays in the Markdown run, so a fence that is still streaming draws as code.
 */

export type Block =
  | { readonly kind: "markdown"; readonly text: string }
  | {
      readonly kind: "fence";
      readonly language: "svg" | "chart";
      readonly source: string;
      readonly fence: string;
    };

/** The fence languages canvas draws. Any other language stays Markdown. */
const LANGUAGES = ["svg", "chart"] as const;

interface Fence {
  readonly character: string;
  readonly length: number;
  readonly info: string;
}

const OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[ \t]*$/;
const CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

function languageOf(info: string): "svg" | "chart" | undefined {
  const name = info.toLowerCase();
  return LANGUAGES.find((language) => language === name);
}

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
    const language = open === undefined ? undefined : languageOf(open.info);
    if (open === undefined || language === undefined) {
      run.push(lines[index] ?? "");
      continue;
    }
    const end = closing(lines, index + 1, open);
    if (end < 0) {
      // Unfinished: it, and everything after it, stays exactly as pi draws it.
      run.push(...lines.slice(index));
      break;
    }
    if (run.length > 0) blocks.push({ kind: "markdown", text: run.join("\n") });
    run = [];
    blocks.push({
      kind: "fence",
      language,
      source: lines.slice(index + 1, end).join("\n"),
      fence: lines.slice(index, end + 1).join("\n"),
    });
    index = end;
  }
  if (run.length > 0) blocks.push({ kind: "markdown", text: run.join("\n") });
  return blocks;
}
