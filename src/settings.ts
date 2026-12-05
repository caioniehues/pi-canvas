/**
 * canvas.json: the one file that holds canvas's settings, in pi's agent directory.
 *
 * pi has no schema for an extension's file, so the values are checked by hand at load (ADR 0002: no schema library).
 * One invalid value discards the whole file and keeps the defaults, and the caller shows one warning. A missing file
 * is not a mistake: it gives the defaults and no warning. Unknown keys are ignored, so a newer canvas can write a key
 * this one does not know.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

/** What canvas draws in replies. */
export interface FiguresSettings {
  /** Off: pi draws every reply. */
  readonly enabled: boolean;
  /** Off: a table of numbers stays a plain table. */
  readonly tableCharts: boolean;
  /** The tallest a Figure may be drawn, in terminal rows. */
  readonly maxRows: number;
}

export interface Settings {
  readonly figures: FiguresSettings;
}

export const DEFAULTS: Settings = {
  figures: { enabled: true, tableCharts: true, maxRows: 30 },
};

/** The tallest a Figure may be asked to be. Beyond this a "Figure" fills the screen and stops being one. */
const MAX_ROWS_LIMIT = 60;

export interface SettingsLoad {
  readonly settings: Settings;
  /** True when the file was there but a value was invalid, so the whole file was discarded. */
  readonly invalid: boolean;
}

/** `canvas.json` in pi's agent directory, which `PI_CODING_AGENT_DIR` and `--agent-dir` move; read on every call. */
export function settingsPath(): string {
  return join(getAgentDir(), "canvas.json");
}

/** What the file holds, or the defaults and why. A missing file gives the defaults and no warning. */
export function readSettings(file: string = settingsPath()): SettingsLoad {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    // A file that is not there is the normal first run; one that cannot be read is a mistake worth a warning.
    const code = (error as NodeJS.ErrnoException).code;
    return { settings: DEFAULTS, invalid: code !== "ENOENT" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { settings: DEFAULTS, invalid: true };
  }
  const settings = parseSettings(parsed);
  return settings === undefined
    ? { settings: DEFAULTS, invalid: true }
    : { settings, invalid: false };
}

/** The settings the file describes, or undefined when any value is of the wrong type. */
function parseSettings(value: unknown): Settings | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const figures = (value as { figures?: unknown }).figures;
  if (figures === undefined) return DEFAULTS;
  if (typeof figures !== "object" || figures === null || Array.isArray(figures)) return undefined;
  const record = figures as Record<string, unknown>;
  const enabled = boolean(record["enabled"], true);
  const tableCharts = boolean(record["tableCharts"], true);
  const maxRows = rows(record["maxRows"], DEFAULTS.figures.maxRows);
  if (enabled === undefined || tableCharts === undefined || maxRows === undefined) return undefined;
  return { figures: { enabled, tableCharts, maxRows } };
}

/** A setting that is a boolean, its default when absent, or undefined when it is something else. */
function boolean(value: unknown, fallback: boolean): boolean | undefined {
  if (value === undefined) return fallback;
  return typeof value === "boolean" ? value : undefined;
}

/** A row count: a whole number from 1 to the limit, its default when absent. */
function rows(value: unknown, fallback: number): number | undefined {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value)) return undefined;
  return value >= 1 && value <= MAX_ROWS_LIMIT ? value : undefined;
}

/** Writes the file, as `/canvas` does. Returns why it could not be written, or undefined when it was. */
export function writeSettings(
  settings: Settings,
  file: string = settingsPath(),
): string | undefined {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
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
