/**
 * The fence oracle: pi draws Markdown with `marked`, so the fences `marked` finds at the top level of a reply are
 * the fences a reader sees. Every SVG fence `marked` finds there becomes a picture, and nothing else does. The corpus
 * holds the fence shapes models write; add a case whenever a reply draws a fence wrong. One deliberate difference:
 * `marked` closes an unclosed fence at the end of the reply, but canvas treats it as still streaming and keeps it code.
 */
import { marked, type Tokens } from "marked";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import { fakePi, type Loaded, kitty, pictures, renderReply, reply } from "../test-support.ts";

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';

const CORPUS: Readonly<Record<string, string>> = {
  "a plain fence": `Here:\n\n\`\`\`svg\n${SVG}\n\`\`\`\n\nDone.`,
  "words after the language": `\`\`\`svg title="logo" lang=en\n${SVG}\n\`\`\``,
  "a capitalised language": `\`\`\`SVG\n${SVG}\n\`\`\``,
  "a tilde fence": `~~~svg\n${SVG}\n~~~`,
  "a longer fence": `\`\`\`\`svg\n${SVG}\n\`\`\`\``,
  "a longer closing line": `\`\`\`svg\n${SVG}\n\`\`\`\`\`\``,
  "a fence indented three spaces": `   \`\`\`svg\n${SVG}\n   \`\`\``,
  "a space before the language": `\`\`\` svg\n${SVG}\n\`\`\``,
  "CRLF line ends": `Here:\r\n\r\n\`\`\`svg\r\n${SVG}\r\n\`\`\`\r\n\r\nDone.`,
  "trailing spaces on the closing line": `\`\`\`svg\n${SVG}\n\`\`\`   \n\nDone.`,
  "two fences in a row": `\`\`\`svg\n${SVG}\n\`\`\`\n\`\`\`svg\n${SVG}\n\`\`\``,
  "a code fence with words after its language, then an SVG fence": `\`\`\`ts example\nconst x = 1;\n\`\`\`\n\n\`\`\`svg\n${SVG}\n\`\`\``,
  "an SVG fence inside a longer code fence": `\`\`\`\`md\n\`\`\`svg\n${SVG}\n\`\`\`\n\`\`\`\``,
  "an SVG fence inside a tilde fence": `~~~text\n\`\`\`svg\n${SVG}\n\`\`\`\n~~~`,
  "a tilde line that does not close a backtick fence": `\`\`\`svg\n${SVG.replace("</svg>", "\n~~~\n</svg>")}\n\`\`\``,
  "an unclosed fence": `Here:\n\n\`\`\`svg\n${SVG}`,
  "an xml fence": `\`\`\`xml\n${SVG}\n\`\`\``,
  "a fence indented four spaces is a code block": `Here:\n\n    \`\`\`svg\n    ${SVG}\n    \`\`\``,
  "inline code with three backticks": `Write \`\`\`svg\`\`\` to draw.\n\n\`\`\`svg\n${SVG}\n\`\`\``,
};

/** The closed SVG fences `marked` finds at the top level of `text`: the ones pi draws as their own block. */
function svgFences(text: string): number {
  return marked
    .lexer(text)
    .filter((token): token is Tokens.Code => token.type === "code")
    .filter((token) => token.codeBlockStyle !== "indented")
    .filter((token) => /\n {0,3}(`{3,}|~{3,})[ \t\r]*\n*$/.test(token.raw))
    .filter((token) => (token.lang ?? "").trim().split(/\s/)[0]?.toLowerCase() === "svg").length;
}

let loaded: Loaded | undefined;

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
});

describe("the fences a reply draws as pictures", () => {
  for (const [name, text] of Object.entries(CORPUS)) {
    it(`match the SVG fences marked finds: ${name}`, () => {
      kitty();
      loaded = fakePi();
      makeFigures()(loaded.api);
      expect(pictures(renderReply(reply(text), 100))).toHaveLength(svgFences(text));
    });
  }
});
