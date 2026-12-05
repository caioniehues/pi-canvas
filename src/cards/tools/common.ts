// Helpers the tool cards share: reading arguments and results.

import type { CardResult } from "../card.ts";

/** A string argument, or undefined when the model sent something else or it has not streamed yet. */
export function stringArg(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  return typeof value === "string" ? value : undefined;
}

/** A finite number argument, accepting numeric strings as models sometimes send them. */
export function numberArg(args: Record<string, unknown>, key: string): number | undefined {
  const value = args[key];
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
}

/** The text blocks of a result joined, or undefined before there is a result. */
export function resultText(result: CardResult | undefined): string | undefined {
  if (!result) return undefined;
  return result.content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n");
}

/** Lines of text, dropping one trailing empty line. */
export function lines(text: string): string[] {
  const rows = text.replace(/\r\n/g, "\n").split("\n");
  if (rows.length > 1 && rows.at(-1) === "") rows.pop();
  return rows;
}
