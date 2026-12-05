/**
 * cards — each tool call drawn as an oh-my-pi style Card: the call in the top border, the result in the body, and its
 * facts in the bottom border.
 *
 * canvas registers one tool renderer. It replaces pi's drawing of the tools canvas has a card for; for every other
 * tool it returns what `next()` gives, so a tool that pi or another extension draws keeps that drawing. The settings
 * are the ones `canvas.json` holds, shared with the figures entry so `/canvas` reaches both.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerCanvasCommand } from "./src/canvas-command.ts";
import { createCodemode } from "./src/cards/codemode/extension.ts";
import { createResolver } from "./src/cards/index.ts";
import { setCardGlyphMode } from "./src/cards/symbols.ts";
import { settingsStore, warnInvalid } from "./src/settings.ts";

export function makeCards(): (pi: ExtensionAPI) => void {
  return (pi) => {
    const store = settingsStore();
    // Whichever entry loads registers the menu, and only once: a cards-only setup still has `/canvas`.
    registerCanvasCommand(pi, store);
    setCardGlyphMode(store.current().cards.icons);
    pi.registerToolRenderer(
      createResolver(
        () => store.current().cards,
        createCodemode(pi, () => store.current().cards.enabled),
      ),
    );
    pi.on("session_start", (_event, ctx) =>
      warnInvalid(store, (message) => ctx.ui.notify(message, "warning")),
    );
  };
}

export default makeCards();
