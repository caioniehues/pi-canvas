/**
 * The Prompt hint: short system-prompt sections that tell the model what canvas can draw in a reply and how to title a
 * codemode script. Each hint is a named section, so either one can be on while the other is off.
 *
 * pi sends the figures hint only in an interactive run, when the terminal draws pictures and figures are on, so print
 * mode, RPC mode and a text terminal pay no tokens for it. The title request goes only to a run that draws cards and
 * can call codemode or python-codemode's `code` tool.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { FiguresSettings } from "./settings.ts";

/**
 * What the model may write, in about 80 tokens: an SVG fence, a Chart fence with pi-unicode-charts' types, a table
 * that becomes a chart when that setting is on, and a local image. gpt-tokenizer counts 99 tokens (o200k_base) with
 * the Table chart sentence, 81 without it.
 */
const HINT_START = `Figures draw pictures in your reply:
- \`\`\`svg: a self-contained SVG, no external files or URLs.
- \`\`\`chart: \`type: bar|line|scatter|sparkline|heatmap|pie\`, optional \`title:\`, \`series: A, B\`, \`data:\` rows \`Label value\`.`;
const TABLE_CHARTS = "\n- A numbers table (2-40 rows, labels first) is charted automatically.";
const HINT_END = `
- \`![alt](path)\` shows a local image.
Prefer these to ASCII art.`;

/** The hint for the figures settings in force: a setting that is off promises nothing the reply would not draw. */
function promptHint(figures: FiguresSettings): string {
  return `${HINT_START}${figures.tableCharts ? TABLE_CHARTS : ""}${HINT_END}`;
}

/** The section pi tags the hint with, so turning figures off removes exactly this text. */
const HINT_SECTION = "canvas_figures";

/**
 * What a script should say about itself: gpt-tokenizer counts 75 tokens (o200k_base). The comment is the only thing a **Codemode card** can use
 * as a title, so the model writes it in the language of the user's request. A Python `code` call gets no Codemode
 * card, and a `//` line is not Python, so the request names only the JavaScript and TypeScript calls.
 */
const CODEMODE_TITLE_HINT = `Start every codemode script, and every JavaScript or TypeScript \`code\` call, with a one-line \`// <what this script does>\` comment in the language the user writes in. The user sees it as the script's title. A \`#!language\` line and a \`// @options:\` line, when used, stay first and the comment follows them.`;

/** The section pi tags the codemode title request with. */
const CODEMODE_TITLES_SECTION = "codemode_titles";

/** The tools whose scripts a **Codemode card** draws: pi's codemode and python-codemode's merged `code` tool. */
const SCRIPT_TOOLS = ["codemode", "code"];

/**
 * Registers the `before_agent_start` handler for the codemode title request. Cards draw only in an interactive run,
 * and the request is only useful while one of `SCRIPT_TOOLS` is active. `cardsOn` reports `cards.enabled`.
 */
export function installCodemodeTitles(pi: ExtensionAPI, cardsOn: () => boolean): void {
  pi.on("before_agent_start", (event, ctx) => {
    const options = event.systemPromptOptions;
    const active = pi.getActiveTools();
    if (ctx.mode !== "tui" || !cardsOn() || !SCRIPT_TOOLS.some((tool) => active.includes(tool))) {
      delete options.sections[CODEMODE_TITLES_SECTION];
      return;
    }
    // A forced system prompt replaces the whole prompt, so a section would never reach the model.
    if (options.forceSystemPrompt !== undefined) {
      if (!options.forceSystemPrompt.includes(CODEMODE_TITLE_HINT)) {
        options.forceSystemPrompt = `${options.forceSystemPrompt}\n\n${CODEMODE_TITLE_HINT}`;
      }
      return;
    }
    options.sections[CODEMODE_TITLES_SECTION] = CODEMODE_TITLE_HINT;
  });
}

/**
 * Registers the `before_agent_start` handler. `canDrawPictures` reports both the terminal capability and pi's
 * `terminal.showImages` setting; with the figures settings, they decide whether a hint is sent and what it says.
 */
export function installPromptHint(
  pi: ExtensionAPI,
  canDrawPictures: () => boolean,
  figures: () => FiguresSettings,
): void {
  pi.on("before_agent_start", (event, ctx) => {
    const options = event.systemPromptOptions;
    const settings = figures();
    if (ctx.mode !== "tui" || !canDrawPictures() || !settings.enabled) {
      delete options.sections[HINT_SECTION];
      return;
    }
    const hint = promptHint(settings);
    // A forced system prompt replaces the whole prompt, so a section would never reach the model.
    if (options.forceSystemPrompt !== undefined) {
      if (!options.forceSystemPrompt.includes(hint)) {
        options.forceSystemPrompt = `${options.forceSystemPrompt}\n\n${hint}`;
      }
      return;
    }
    options.sections[HINT_SECTION] = hint;
  });
}
