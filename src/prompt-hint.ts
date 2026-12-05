/**
 * The Prompt hint: a short system-prompt section that tells the model which Figures it can write in a reply.
 *
 * This module is the one place the hint text lives, so a later ticket adds its request here (#14 adds the codemode
 * title). pi sends the hint only in an interactive run, when the terminal draws pictures and figures are on, so print
 * mode, RPC mode and a text terminal pay no tokens for it.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { figuresEnabled } from "./settings.ts";

/**
 * What the model may write, in about 80 tokens: an SVG fence, a Chart fence with pi-unicode-charts' types, a table
 * that becomes a chart, and a local image. gpt-tokenizer counts 99 tokens (o200k_base).
 */
export const PROMPT_HINT = `Figures draw pictures in your reply:
- \`\`\`svg: a self-contained SVG, no external files or URLs.
- \`\`\`chart: \`type: bar|line|scatter|sparkline|heatmap|pie\`, optional \`title:\`, \`series: A, B\`, \`data:\` rows \`Label value\`.
- A numbers table (2-40 rows, labels first) is charted automatically.
- \`![alt](path)\` shows a local image.
Prefer these to ASCII art.`;

/** The section pi tags the hint with, so turning figures off removes exactly this text. */
export const HINT_SECTION = "canvas_figures";

/**
 * Registers the `before_agent_start` handler. `canDrawPictures` reports both the terminal capability and pi's
 * `terminal.showImages` setting, which together decide whether figures draw.
 */
export function installPromptHint(pi: ExtensionAPI, canDrawPictures: () => boolean): void {
  pi.on("before_agent_start", (event, ctx) => {
    const options = event.systemPromptOptions;
    if (ctx.mode !== "tui" || !canDrawPictures() || !figuresEnabled()) {
      delete options.sections[HINT_SECTION];
      return;
    }
    // A forced system prompt replaces the whole prompt, so a section would never reach the model.
    if (options.forceSystemPrompt !== undefined) {
      if (!options.forceSystemPrompt.includes(PROMPT_HINT)) {
        options.forceSystemPrompt = `${options.forceSystemPrompt}\n\n${PROMPT_HINT}`;
      }
      return;
    }
    options.sections[HINT_SECTION] = PROMPT_HINT;
  });
}
