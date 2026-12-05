/**
 * figures — SVG fences in an assistant reply, drawn as pictures (ADR 0001).
 *
 * At load canvas checks the pi internals it patches. When one is missing or changed, figures stay off, pi draws the
 * reply as it always does, and one warning says why. Otherwise the patch is installed once per process and this load
 * binds the drawing hook; `/reload` clears the old binding on shutdown, so no reply ever draws two pictures.
 */
import type { ExtensionAPI, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { runCanvasCommand } from "../canvas-command.ts";
import { DARK_PALETTE, type ChartPalette, chartPalette } from "../chart/palette.ts";
import { installPromptHint } from "../prompt-hint.ts";
import { type Settings, readSettings, settingsPath, writeSettings } from "../settings.ts";
import { type FigureInternals, checkInternals, piInternals } from "./internals.ts";
import { bindFigures, installFiguresPatch, watchFiguresExpanded } from "./patch.ts";
import { makeHook } from "./plan.ts";

export interface FiguresOptions {
  /** Replaces an internal, for a test that drives the Internals check. */
  readonly internals?: Partial<FigureInternals>;
}

/** The settings files already warned about, so a second load of the same file stays quiet. */
const warned = new Set<string>();

export function makeFigures(options: FiguresOptions = {}): (pi: ExtensionAPI) => void {
  return (pi) => {
    // The settings are read once at load and kept current by "/canvas", so a change applies to the next reply; a hand
    // edit of the file takes effect at the next "/reload".
    const loaded = readSettings();
    const path = settingsPath();
    let settings: Settings = loaded.settings;
    const internals: FigureInternals = { ...piInternals(), ...options.internals };
    // The menu exists whether or not figures draw: it also owns the settings the Internals check left alone.
    pi.registerCommand("canvas", {
      description: "Canvas settings",
      handler: async (_args, ctx) =>
        runCanvasCommand(ctx, {
          current: () => settings,
          update: (next) => {
            const error = writeSettings(next);
            if (error === undefined) settings = next;
            return error;
          },
        }),
    });
    const report = checkInternals(internals);
    if (!report.ok || !installFiguresPatch(internals)) {
      const changed =
        report.missing.length > 0
          ? report.missing.join(", ")
          : "AssistantMessageComponent.updateContent";
      pi.on("session_start", (_event, ctx) => {
        ctx.ui.notify(`canvas figures are off: this pi changed ${changed}`, "warning");
      });
      return;
    }
    // A Local image resolves against the session's working directory, which pi hands over at session start.
    let cwd = process.cwd();
    // pi's `terminal.showImages` (default true) is read there too: pi has no settings while extensions load.
    let images = true;
    // pi's expand key toggles its tool output state; the drawing reads it, so no key is canvas's own.
    let stopWatching: (() => void) | undefined;
    const dispose = bindFigures(
      makeHook(
        internals,
        () => cwd,
        () => images,
        () => settings.figures,
        currentPalette(pi),
      ),
    );
    // The hint tells the model which figures it may write, and follows the same gate: the terminal draws pictures and
    // pi's `terminal.showImages` allows them.
    installPromptHint(
      pi,
      () => internals.getCapabilities().images !== null && images,
      () => settings.figures.enabled,
    );
    pi.on("session_start", (_event, ctx) => {
      if (loaded.invalid && !warned.has(path)) {
        warned.add(path);
        ctx.ui.notify(
          `canvas: ${path} has an invalid value, so canvas uses the defaults`,
          "warning",
        );
      }
      cwd = ctx.cwd;
      images = pi.getSettings().terminal?.showImages ?? true;
      stopWatching?.();
      stopWatching = watchFiguresExpanded(() => ctx.ui.getToolsExpanded());
    });
    pi.on("session_shutdown", () => {
      stopWatching?.();
      stopWatching = undefined;
      dispose();
    });
  };
}

export default makeFigures();

/**
 * The palette of the session's theme, read at drawing time so a theme change reaches the next chart. Before a session
 * starts, charts use the dark palette.
 */
function currentPalette(pi: ExtensionAPI): () => ChartPalette {
  let ui: ExtensionUIContext | undefined;
  pi.on("session_start", (_event, ctx) => {
    ui = ctx.ui;
  });
  return () => {
    const theme = ui?.theme;
    return theme === undefined ? DARK_PALETTE : chartPalette(theme);
  };
}
