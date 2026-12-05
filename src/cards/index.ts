/**
 * Picks the drawing for one tool. A tool canvas has a card for gets it, MCP tools and every tool that nothing else
 * draws get the Generic card, and any other tool returns what `next()` gives, so the tool's own renderers and other
 * extensions keep drawing it.
 */

import type { ToolRendererResolver, ToolRenderers } from "@earendil-works/pi-coding-agent";
import type { CardsSettings } from "../settings.ts";
import { type CardBuilder, createCardRenderers } from "./card.ts";
import { CODE_TOOL_NAME, createCodeRenderers } from "./codemode/code-tool.ts";
import { CODEMODE_TOOL_NAME } from "./codemode/extension.ts";
import { bashCard } from "./tools/bash.ts";
import { editCard } from "./tools/edit.ts";
import { createGenericCard } from "./tools/generic.ts";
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

// pi's MCP support draws its tools as one plain line, and a resumed session has calls to tools whose server has not
// connected yet, so MCP tools always get the Generic card.
const MCP_PREFIX = "mcp__";

/** Builds the renderer canvas registers with `pi.registerToolRenderer`. */
export function createResolver(
  settings: () => CardsSettings,
  codemode: CardBuilder,
): ToolRendererResolver {
  const cache = new Map<string, ToolRenderers>();
  const cached = (toolName: string, build: () => ToolRenderers): ToolRenderers => {
    let renderers = cache.get(toolName);
    if (renderers === undefined) {
      renderers = build();
      cache.set(toolName, renderers);
    }
    return renderers;
  };
  return (toolName, next) => {
    // The settings are read on every resolution, so a change made while pi runs reaches the next row.
    const current = settings();
    if (!current.enabled || current.exclude.includes(toolName)) return next();
    // The codemode card needs the live call state, so the extension builds it once and hands it in.
    if (toolName === CODEMODE_TOOL_NAME) {
      return cached(toolName, () => createCardRenderers(codemode));
    }
    // python-codemode's merged tool runs its JavaScript in the codemode sandbox, so those calls get the same card.
    if (toolName === CODE_TOOL_NAME) {
      return cached(toolName, () => createCodeRenderers(codemode, next()));
    }
    const build = CARDS[toolName];
    if (build !== undefined) return cached(toolName, () => createCardRenderers(build));
    if (toolName.startsWith(MCP_PREFIX)) {
      return cached(toolName, () => createCardRenderers(createGenericCard(toolName)));
    }
    const own = next();
    // A tool that another extension or pi itself draws keeps that drawing; the Generic card fills the gap.
    if (own?.renderCall !== undefined || own?.renderResult !== undefined) return own;
    return cached(toolName, () => createCardRenderers(createGenericCard(toolName)));
  };
}
