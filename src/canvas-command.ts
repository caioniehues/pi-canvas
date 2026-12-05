/**
 * `/canvas`: pi-tui's settings list, one row per canvas setting (`docs/pi-internals.md` § "/canvas").
 *
 * The command opens as an overlay, so the transcript stays in view. Every key press that changes a row saves the file
 * and applies the value at once, and `tui.requestRender()` redraws. In a mode with no settings UI the command does
 * nothing: print, JSON and RPC runs have no menu.
 */
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { getSettingsListTheme } from "@earendil-works/pi-coding-agent";
import { SettingsList, type SettingItem } from "@earendil-works/pi-tui";
import { setCardGlyphMode } from "./cards/symbols.ts";
import { parseIconMode, type Settings, type SettingsStore } from "./settings.ts";

/** The rows `/canvas` shows. */
function rows(settings: Settings): SettingItem[] {
  return [
    {
      id: "figures.enabled",
      label: "Figures",
      description: "Draw SVG fences, chart fences, table charts and local images in replies.",
      currentValue: String(settings.figures.enabled),
      values: ["true", "false"],
    },
    {
      id: "figures.tableCharts",
      label: "Table charts",
      description: "Draw a chart after a Markdown table of numbers.",
      currentValue: String(settings.figures.tableCharts),
      values: ["true", "false"],
    },
    {
      id: "figures.maxRows",
      label: "Figure rows",
      description: "The tallest a Figure may be drawn, in terminal rows (1 to 60).",
      currentValue: String(settings.figures.maxRows),
      values: ["12", "20", "30", "40", "60"],
    },
    {
      id: "cards.enabled",
      label: "Cards",
      description: "Draw each tool call as a framed card.",
      currentValue: String(settings.cards.enabled),
      values: ["true", "false"],
    },
    {
      id: "cards.icons",
      label: "Card icons",
      description: "Unicode, Nerd Font or ASCII symbols in cards.",
      currentValue: settings.cards.icons,
      values: ["unicode", "nerd", "ascii"],
    },
  ];
}

/** One row's value applied to the settings. An unknown row leaves them as they are. */
export function setSetting(settings: Settings, id: string, value: string): Settings {
  switch (id) {
    case "figures.enabled":
      return { ...settings, figures: { ...settings.figures, enabled: value === "true" } };
    case "figures.tableCharts":
      return { ...settings, figures: { ...settings.figures, tableCharts: value === "true" } };
    case "figures.maxRows":
      return { ...settings, figures: { ...settings.figures, maxRows: Number(value) } };
    case "cards.enabled":
      return { ...settings, cards: { ...settings.cards, enabled: value === "true" } };
    case "cards.icons": {
      const icons = parseIconMode(value);
      return icons === undefined ? settings : { ...settings, cards: { ...settings.cards, icons } };
    }
    default:
      return settings;
  }
}

/**
 * Registers `/canvas` for a load. Both entries call this, and pi renames a second command to `canvas:1`, so the slot
 * keeps one registration per process: it lives on `globalThis` because pi loads each entry as its own module graph. A
 * `/reload` emits `session_shutdown` to the old load and then loads new entries in the same process, so the slot gives
 * the new load a registration of its own.
 */
const SLOT = Symbol.for("pi-canvas.canvas-command");

interface CommandSlot {
  registered: boolean;
}

function commandSlot(): CommandSlot {
  const holder = globalThis as unknown as Record<symbol, CommandSlot | undefined>;
  holder[SLOT] ??= { registered: false };
  return holder[SLOT];
}

export function registerCanvasCommand(pi: ExtensionAPI, store: SettingsStore): void {
  const slot = commandSlot();
  pi.on("session_shutdown", () => {
    slot.registered = false;
  });
  if (slot.registered) return;
  slot.registered = true;
  pi.registerCommand("canvas", {
    description: "Canvas settings",
    handler: async (_args, ctx) => runCanvasCommand(ctx, store),
  });
}

/** Runs `/canvas`; what a change draws next needs no restart, because the drawing reads the store each time. */
export async function runCanvasCommand(
  ctx: ExtensionCommandContext,
  store: SettingsStore,
): Promise<void> {
  // The menu is terminal-only: a print, JSON or RPC run has nowhere to show it.
  if (ctx.mode !== "tui") return;
  await ctx.ui.custom<void>(
    (tui, _theme, _keybindings, done) => {
      const list = new SettingsList(
        rows(store.current()),
        10,
        getSettingsListTheme(),
        (id, value) => {
          const next = setSetting(store.current(), id, value);
          const error = store.update(next);
          if (error !== undefined) {
            ctx.ui.notify(`canvas: cannot write canvas.json: ${error}`, "error");
          } else {
            // Cards already on screen redraw with the new set; new rows start with it.
            setCardGlyphMode(next.cards.icons);
          }
          tui.requestRender();
        },
        () => done(undefined),
        { enableSearch: false },
      );
      return {
        capturesViewportInput: true,
        render: (width: number) => list.render(width),
        invalidate: () => list.invalidate(),
        handleInput: (data: string) => {
          list.handleInput(data);
          tui.requestRender();
        },
      };
    },
    { overlay: true },
  );
}
