/**
 * figures — SVG fences in an assistant reply, drawn as pictures (ADR 0001).
 *
 * At load canvas checks the pi internals it patches. When one is missing or changed, figures stay off, pi draws the
 * reply as it always does, and one warning says why. Otherwise the patch is installed once per process and this load
 * binds the drawing hook; `/reload` clears the old binding on shutdown, so no reply ever draws two pictures.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type FigureInternals, checkInternals, piInternals } from "./internals.ts";
import { bindFigures, installFiguresPatch, watchFiguresExpanded } from "./patch.ts";
import { makeHook } from "./plan.ts";

export interface FiguresOptions {
  /** Replaces an internal, for a test that drives the Internals check. */
  readonly internals?: Partial<FigureInternals>;
}

export function makeFigures(options: FiguresOptions = {}): (pi: ExtensionAPI) => void {
  return (pi) => {
    const internals: FigureInternals = { ...piInternals(), ...options.internals };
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
      ),
    );
    pi.on("session_start", (_event, ctx) => {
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
