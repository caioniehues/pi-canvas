/**
 * Picks the drawing for one tool. A tool canvas has a card for gets it; every other tool returns what `next()` gives,
 * so the tool's own renderers and other extensions keep drawing it.
 */

import type { ToolRendererResolver, ToolRenderers } from "@earendil-works/pi-coding-agent";
import { type CardBuilder, createCardRenderers } from "./card.ts";
import { bashCard } from "./tools/bash.ts";
import { editCard } from "./tools/edit.ts";
import { readCard } from "./tools/read.ts";
import { findCard, grepCard, lsCard } from "./tools/search.ts";
import { writeCard } from "./tools/write.ts";

const CARDS: Record<string, CardBuilder> = {
  bash: bashCard,
  read: readCard,
  grep: grepCard,
  find: findCard,
  ls: lsCard,
  edit: editCard,
  write: writeCard,
};

/** Builds the renderer canvas registers with `pi.registerToolRenderer`. */
export function createResolver(): ToolRendererResolver {
  const cache = new Map<string, ToolRenderers>();
  return (toolName, next) => {
    const build = CARDS[toolName];
    if (build === undefined) return next();
    let renderers = cache.get(toolName);
    if (renderers === undefined) {
      renderers = createCardRenderers(build);
      cache.set(toolName, renderers);
    }
    return renderers;
  };
}
