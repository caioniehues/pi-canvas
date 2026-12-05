// What a codemode script records about itself: its opening comment, its nested calls and the output it produced.

import { homedir } from "node:os";
import { stripVTControlCharacters } from "node:util";
import { TEXT } from "../symbols.ts";

const SCRIPT_HEADER = /^Script (completed|failed)\nWall time ([\d.]+) seconds\nOutput:\n$/;
const OUTPUT_FRAMING = /^(<\/?console_output>|==> text \d+\/\d+ <==)$/;
const OPTIONS_LINE = "// @options:";
/** A leading `cd` or `VAR=value` followed by a separator: setup, not what the command is about. */
const LEADING_CD = /^\s*cd\s+("[^"]*"|'[^']*'|[^\s;&]+)\s*(?:&&|;|\n)\s*/;
const LEADING_ASSIGNMENT = /^\s*[A-Za-z_]\w*=("[^"]*"|'[^']*'|[^\s;&]*)\s*(?:&&|;|\n)\s*/;
/** Fields that name what a tool acts on, most telling first. */
const SUBJECT_FIELDS = ["path", "file_path", "url", "query", "pattern"];
const TAIL_CHARS = 2000;

/** The script's opening comment, which says what it is for. */
export function scriptTitle(code: string): string | undefined {
  for (const line of code.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(OPTIONS_LINE)) continue;
    return /^\/\/\s*(.+)$/.exec(trimmed)?.[1];
  }
  return undefined;
}

/** The output a script produced, without the header that frames it for the model. */
export interface ScriptOutput {
  text: string;
  /** Wall time from the result header, in milliseconds. */
  wallTimeMs: number | undefined;
}

/** Reads the output out of a script result. */
export function parseScriptOutput(
  content: ReadonlyArray<{ type: string; text?: string }>,
): ScriptOutput {
  const header = content[0]?.type === "text" ? SCRIPT_HEADER.exec(content[0].text ?? "") : null;
  const items = header ? content.slice(1) : content;
  const text = items
    .filter((item) => item.type === "text")
    .map((item) => item.text ?? "")
    .join("\n")
    .split("\n")
    .filter((line) => !OUTPUT_FRAMING.test(line.trim()))
    .join("\n")
    .trim();
  return { text, wallTimeMs: header ? Number(header[2]) * 1000 : undefined };
}

/** A path as a row shows it, relative to the session's directory. */
export function shortenPath(path: string, cwd: string): string {
  if (path === cwd) return ".";
  if (path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1);
  const home = homedir();
  return path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** One-line description of a nested call, from its arguments. */
export interface CallSummary {
  /** What ran: `$` for shell commands, otherwise the tool name. */
  label: string;
  detail: string;
  /** Directory a shell command moved to, when it is not the session's. */
  where?: string | undefined;
}

function unquote(path: string): string {
  return path.replace(/^["']|["']$/g, "");
}

function summarizeCommand(command: string, cwd: string): CallSummary {
  let rest = command;
  let where: string | undefined;
  for (;;) {
    const cd = LEADING_CD.exec(rest);
    const assignment = cd ? null : LEADING_ASSIGNMENT.exec(rest);
    if (!cd && !assignment) break;
    if (cd) where = unquote(cd[1] ?? "");
    rest = rest.slice((cd ?? assignment)?.[0].length);
  }
  const lines = rest
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  const shortened = where ? shortenPath(where, cwd) : undefined;
  return {
    label: "$",
    // The line-break marker keeps a multi-line command on its row, where the width decides how much of it shows.
    detail: lines.join(TEXT.lineBreak) || command.trim(),
    where: shortened === "." ? undefined : shortened,
  };
}

function describeRange(args: Record<string, unknown>): string {
  if (typeof args.offset !== "number" && typeof args.offset !== "string") return "";
  const limit = Number(args.limit);
  const offset = Number(args.offset);
  return limit && offset ? `:${offset}-${offset + limit - 1}` : `:${args.offset}`;
}

/** `mcp__server__tool` reads as `server › tool`. */
export function displayName(name: string): string {
  const [prefix, server, ...tool] = name.split("__");
  return prefix === "mcp" && server && tool.length > 0
    ? `${server}${TEXT.chevron}${tool.join("__")}`
    : name;
}

function summarizeFields(args: Record<string, unknown>, cwd: string): string {
  const subject = SUBJECT_FIELDS.filter((field) => typeof args[field] === "string");
  const others = Object.keys(args).filter((field) => !SUBJECT_FIELDS.includes(field));
  return [...subject, ...others]
    .map((field) => {
      const value = args[field];
      if (typeof value === "string") {
        return field === "path" || field === "file_path" ? shortenPath(value, cwd) : value;
      }
      return typeof value === "number" || typeof value === "boolean" ? String(value) : "";
    })
    .filter(Boolean)
    .join(TEXT.sep)
    .replace(/\s+/g, " ");
}

/** One-line description of a nested call, from the arguments it recorded. */
export function summarizeCall(
  name: string,
  args: Record<string, unknown> | undefined,
  cwd: string,
): CallSummary {
  if (args === undefined) return { label: displayName(name), detail: "" };
  if (name === "bash" && typeof args.command === "string")
    return summarizeCommand(args.command, cwd);
  if (name === "read" && typeof args.path === "string") {
    return { label: "read", detail: shortenPath(args.path, cwd) + describeRange(args) };
  }
  const detail = summarizeFields(args, cwd);
  return { label: displayName(name), detail };
}

/** Time of one nested call: `176ms` below a second, then `2.1s`. */
export function formatActionTime(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

/** The last line of a running call's partial output. */
export function lastOutputLine(
  content: ReadonlyArray<{ type: string; text?: string }> | undefined,
): string | undefined {
  const text = (content ?? [])
    .filter((item) => item.type === "text")
    .map((item) => item.text ?? "")
    .join("\n")
    .slice(-TAIL_CHARS);
  const lines = stripVTControlCharacters(text).split(/[\r\n]+/);
  return lines.findLast((line) => line.trim())?.trim();
}
