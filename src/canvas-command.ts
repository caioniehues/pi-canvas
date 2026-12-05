/**
 * `/canvas`: pi-tui's settings list, one row per canvas setting (`docs/pi-internals.md` § "/canvas").
 *
 * The command opens as an overlay, so the transcript stays in view. Every key press that changes a row saves the file
 * and applies the value at once, and `tui.requestRender()` redraws. In a mode with no settings UI the command does
 * nothing: print, JSON and RPC runs have no menu.
 */
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { getSettingsListTheme } from "@earendil-works/pi-coding-agent";
import { SettingsList, type SettingItem } from "@earendil-works/pi-tui";
import type { Settings } from "./settings.ts";

/** The live settings of one extension load, and the file behind them. */
export interface SettingsStore {
  current(): Settings;
  /** Writes and applies `next`; returns why the file could not be written, or undefined when it was. */
  update(next: Settings): string | undefined;
}

/** The rows `/canvas` shows. #15 adds the cards rows here. */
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
  ];
}

/** One row's value applied to the settings. An unknown row leaves them as they are. */
export function setSetting(settings: Settings, id: string, value: string): Settings {
  switch (id) {
    case "figures.enabled":
      return { figures: { ...settings.figures, enabled: value === "true" } };
    case "figures.tableCharts":
      return { figures: { ...settings.figures, tableCharts: value === "true" } };
    case "figures.maxRows":
      return { figures: { ...settings.figures, maxRows: Number(value) } };
    default:
      return settings;
  }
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
          const error = store.update(setSetting(store.current(), id, value));
          if (error !== undefined) {
            ctx.ui.notify(`canvas: cannot write canvas.json: ${error}`, "error");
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
