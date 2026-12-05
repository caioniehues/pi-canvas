/**
 * figures — SVG fences in an assistant reply, drawn as pictures (ADR 0001).
 *
 * At load canvas checks the pi internals it patches. When one is missing or changed, figures stay off, pi draws the
 * reply as it always does, and one warning says why. Otherwise the patch is installed once per process and this load
 * binds the drawing hook; `/reload` clears the old binding on shutdown, so no reply ever draws two pictures.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type FigureInternals, checkInternals, piInternals } from "./internals.ts";
import { bindFigures, installFiguresPatch } from "./patch.ts";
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
    // A Local image is resolved against the session's working directory, which pi hands over at session start.
    let cwd = process.cwd();
    const dispose = bindFigures(makeHook(internals, () => cwd));
    pi.on("session_start", (_event, ctx) => {
      cwd = ctx.cwd;
    });
    pi.on("session_shutdown", () => {
      dispose();
    });
  };
}

export default makeFigures();
