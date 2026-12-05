// Wires the codemode card into the extension: follows the nested calls a script makes, and hands the card their state.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { CardBuilder } from "../card.ts";
import { installCodemodeTitles } from "../../prompt-hint.ts";
import { createCodemodeCard } from "./card.ts";
import { CHANGES_ENTRY, ChangeLog, readChange } from "./changes.ts";
import { LiveCalls } from "./live.ts";
import { lastOutputLine } from "./summarize.ts";

/** Name of pi's codemode tool. */
export const CODEMODE_TOOL_NAME = "codemode";

/** The text of a tool result, which is the error text of a failed nested call. */
function textOf(result: unknown): string {
  const content = (result as { content?: unknown } | undefined)?.content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((item): item is { type: string; text?: string } => item?.type === "text")
    .map((item) => item.text ?? "")
    .join("\n")
    .trim();
}

/**
 * Subscribes to the events the codemode card needs and returns its builder. The events fire only for nested calls,
 * the ones a script makes; a model-issued call carries no `parentToolCallId`.
 */
export function createCodemode(pi: ExtensionAPI, cardsOn: () => boolean): CardBuilder {
  const live = new LiveCalls();
  const changes = new ChangeLog();
  installCodemodeTitles(pi, cardsOn);
  pi.on("session_start", (_event, ctx) => {
    live.clear();
    // A resumed session keeps the diffs this process never saw: they are in the session file.
    changes.restore(ctx.sessionManager.getEntries());
  });
  pi.on("tool_execution_start", (event) => {
    if (event.parentToolCallId) {
      live.start(event.parentToolCallId, event.toolCallId, event.toolName, event.args);
    }
  });
  pi.on("tool_execution_update", (event) => {
    if (event.parentToolCallId) {
      live.update(
        event.parentToolCallId,
        event.toolCallId,
        lastOutputLine(event.partialResult?.content),
      );
    }
  });
  pi.on("tool_execution_end", (event, ctx) => {
    if (event.parentToolCallId) {
      const call = live.end(
        event.parentToolCallId,
        event.toolCallId,
        event.isError ? "error" : "ok",
        event.durationMs,
        event.isError ? textOf(event.result) : undefined,
      );
      if (event.isError) return;
      const change = readChange(event.toolName, call?.args, event.result, ctx.cwd);
      if (change !== undefined) changes.record(event.parentToolCallId, event.toolCallId, change);
      return;
    }
    // The script itself finished: its record carries the rows, and its change entry keeps the diffs a resumed row draws.
    if (event.toolName !== CODEMODE_TOOL_NAME) return;
    live.drop(event.toolCallId);
    const entry = changes.entry(event.toolCallId);
    if (entry !== undefined) pi.appendEntry(CHANGES_ENTRY, entry);
  });
  return createCodemodeCard(live, changes);
}
