/**
 * cards — each tool call drawn as an oh-my-pi style Card: the call in the top border, the result in the body, and its
 * facts in the bottom border.
 *
 * canvas registers one tool renderer. It replaces pi's drawing of the tools canvas has a card for; for every other
 * tool it returns what `next()` gives, so a tool that pi or another extension draws keeps that drawing.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createCodemode } from "./src/cards/codemode/extension.ts";
import { createResolver } from "./src/cards/index.ts";

export function makeCards(): (pi: ExtensionAPI) => void {
  return (pi) => {
    pi.registerToolRenderer(createResolver(createCodemode(pi)));
  };
}

export default makeCards();
