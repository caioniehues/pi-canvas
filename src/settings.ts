/**
 * canvas settings, read from `canvas.json` in pi's agent directory (`getAgentDir`, which follows
 * `PI_CODING_AGENT_DIR`).
 *
 * This module holds the one key the Prompt hint needs. The full contract — every key, one warning on a bad file, and
 * `/canvas` — arrives with #9 and #15.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

/** Whether figures may draw. A missing, unreadable or malformed file leaves the default: on. */
export function figuresEnabled(): boolean {
  try {
    const parsed = JSON.parse(readFileSync(join(getAgentDir(), "canvas.json"), "utf8")) as {
      figures?: { enabled?: unknown };
    } | null;
    return parsed?.figures?.enabled !== false;
  } catch {
    return true;
  }
}

/** Whether cards may draw. A missing, unreadable or malformed file leaves the default: on. */
export function cardsEnabled(): boolean {
  try {
    const parsed = JSON.parse(readFileSync(join(getAgentDir(), "canvas.json"), "utf8")) as {
      cards?: { enabled?: unknown };
    } | null;
    return parsed?.cards?.enabled !== false;
  } catch {
    return true;
  }
}
