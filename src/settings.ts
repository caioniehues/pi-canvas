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

/** The glyph set a card draws with; `ascii` also switches frames and tree connectors to ASCII. */
export type CardIconMode = "unicode" | "nerd" | "ascii";

/** What canvas draws in place of pi's tool rows. */
export interface CardsSettings {
  /** Off: pi draws every tool. */
  readonly enabled: boolean;
  readonly icons: CardIconMode;
  /** Tool names that always keep pi's own drawing. */
  readonly exclude: readonly string[];
}

export interface Settings {
  readonly figures: FiguresSettings;
  readonly cards: CardsSettings;
}

export const DEFAULTS: Settings = {
  figures: { enabled: true, tableCharts: true, maxRows: 30 },
  cards: { enabled: true, icons: "unicode", exclude: [] },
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
  const record = value as Record<string, unknown>;
  const figures = parseFigures(record["figures"]);
  const cards = parseCards(record["cards"]);
  if (figures === undefined || cards === undefined) return undefined;
  return { figures, cards };
}

function parseFigures(value: unknown): FiguresSettings | undefined {
  if (value === undefined) return DEFAULTS.figures;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const enabled = boolean(record["enabled"], true);
  const tableCharts = boolean(record["tableCharts"], true);
  const maxRows = rows(record["maxRows"], DEFAULTS.figures.maxRows);
  if (enabled === undefined || tableCharts === undefined || maxRows === undefined) return undefined;
  return { enabled, tableCharts, maxRows };
}

function parseCards(value: unknown): CardsSettings | undefined {
  if (value === undefined) return DEFAULTS.cards;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const enabled = boolean(record["enabled"], true);
  const icons =
    record["icons"] === undefined ? DEFAULTS.cards.icons : parseIconMode(record["icons"]);
  const exclude = toolNames(record["exclude"]);
  if (enabled === undefined || icons === undefined || exclude === undefined) return undefined;
  return { enabled, icons, exclude };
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

/** One of the three card glyph sets, or undefined when the value names none. */
export function parseIconMode(value: unknown): CardIconMode | undefined {
  return value === "unicode" || value === "nerd" || value === "ascii" ? value : undefined;
}

/** Tool names to leave to pi: no empty or non-string entry, and no list when absent. */
function toolNames(value: unknown): string[] | undefined {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return undefined;
  const names: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || entry.trim().length === 0) return undefined;
    names.push(entry);
  }
  return names;
}

/** The file's values in force for one process, and the file behind them. */
export interface SettingsStore {
  readonly path: string;
  /** True when the file was there but a value was invalid, so the whole file was discarded. */
  readonly invalid: boolean;
  current(): Settings;
  update(next: Settings): string | undefined;
}

class FileSettings implements SettingsStore {
  readonly path: string;
  invalid = false;
  private settings: Settings = DEFAULTS;

  constructor(path: string) {
    this.path = path;
    this.reload();
  }

  /** Reads the file again, as a new extension load does; `/canvas` writes the file before it applies a value. */
  reload(): void {
    const loaded = readSettings(this.path);
    this.settings = loaded.settings;
    this.invalid = loaded.invalid;
  }

  current(): Settings {
    return this.settings;
  }

  update(next: Settings): string | undefined {
    const error = writeSettings(next, this.path);
    if (error === undefined) this.settings = next;
    return error;
  }
}

const stores = new Map<string, FileSettings>();

/**
 * The live settings of one settings file, shared by the figures entry, the cards entry and `/canvas`. A second load,
 * as `/reload` makes, reads the file again, so a hand edit takes effect then. Tests give each load its own directory.
 */
export function settingsStore(file: string = settingsPath()): SettingsStore {
  const known = stores.get(file);
  if (known !== undefined) {
    known.reload();
    return known;
  }
  const store = new FileSettings(file);
  stores.set(file, store);
  return store;
}

const warned = new Set<string>();

/** Shows one warning per settings file per process, so both entries and a reload stay quiet after the first. */
export function warnInvalid(store: SettingsStore, notify: (message: string) => void): void {
  if (!store.invalid || warned.has(store.path)) return;
  warned.add(store.path);
  notify(`canvas: ${store.path} has an invalid value, so canvas uses the defaults`);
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
