import { AssistantMessageComponent, getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import {
  countOpaquePixels,
  control,
  fakePi,
  type Loaded,
  kitty,
  pictureLines,
  pictures,
  plain,
  prepareTheme,
  renderReply,
  reply,
  rowsBelowPicture,
} from "../test-support.ts";

const BLUE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';

let loaded: Loaded | undefined;

function install(): void {
  loaded = fakePi();
  makeFigures()(loaded.api);
}

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
});

/** The lines of one reply with one fence around `source`, drawn at `width`. */
function fenceLines(source: string, width = 80): readonly string[] {
  return plain(renderReply(reply(`A diagram:\n\n\`\`\`svg\n${source}\n\`\`\`\n\nDone.`), width));
}

describe("a fence that cannot become a picture", () => {
  it("shows the code and one line when the source is over 200 KB", () => {
    kitty();
    install();
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><!--${"x".repeat(210 * 1024)}--></svg>`;
    const lines = fenceLines(source, 120);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(lines.join("\n")).toContain("```svg");
    expect(lines.filter((line) => line.includes("svg: "))).toEqual([
      expect.stringContaining("200 KB limit"),
    ]);
  });

  it("shows the code and one line when the picture is over 4 megapixels", () => {
    kitty();
    install();
    const lines = fenceLines(
      '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="2000"><rect width="3000" height="2000"/></svg>',
    );
    expect(pictureLines(lines)).toHaveLength(0);
    expect(lines.join("\n")).toContain("```svg");
    expect(lines.filter((line) => line.includes("svg: "))).toEqual([
      expect.stringContaining("4 megapixel limit"),
    ]);
  });

  it("shows the code and one line when the SVG is invalid", () => {
    kitty();
    install();
    const lines = fenceLines(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect',
    );
    expect(pictureLines(lines)).toHaveLength(0);
    expect(lines.join("\n")).toContain("```svg");
    expect(lines.filter((line) => line.includes("svg: "))).toEqual([
      expect.stringContaining("svg: the SVG could not be read"),
    ]);
  });
});

describe("the fence line", () => {
  it("becomes a picture when the info string carries words after the language", () => {
    kitty();
    install();
    const lines = renderReply(reply(`\`\`\`svg title="blue"\n${BLUE}\n\`\`\``), 80);
    expect(pictures(lines)).toHaveLength(1);
  });

  it("leaves the fences after it intact when the info string carries extra words", () => {
    kitty();
    install();
    const text = `\`\`\`ts example\nconst x = 1;\n\`\`\`\n\n\`\`\`svg\n${BLUE}\n\`\`\``;
    expect(pictures(renderReply(reply(text), 80))).toHaveLength(1);
  });

  it("becomes a picture when the reply ends its lines with CRLF", () => {
    kitty();
    install();
    const lines = renderReply(reply(`A diagram:\r\n\r\n\`\`\`svg\r\n${BLUE}\r\n\`\`\`\r\n`), 80);
    expect(pictures(lines)).toHaveLength(1);
  });
});

describe("what a picture is allowed to reach", () => {
  it("draws no HTML from a foreignObject", () => {
    kitty();
    install();
    const source =
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><foreignObject width="100" height="50"><div xmlns="http://www.w3.org/1999/xhtml">secret text</div></foreignObject></svg>';
    const lines = renderReply(reply(`\`\`\`svg\n${source}\n\`\`\``), 80);
    const [picture] = pictures(lines);
    expect(picture).toBeDefined();
    expect(countOpaquePixels(picture?.base64 ?? "")).toBe(0);
  });

  it("draws nothing from an external href", () => {
    kitty();
    install();
    const source =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="50"><image xlink:href="file:///etc/hostname" width="100" height="50"/><image href="https://example.com/x.png" width="100" height="50"/></svg>';
    const lines = renderReply(reply(`\`\`\`svg\n${source}\n\`\`\``), 80);
    const [picture] = pictures(lines);
    expect(picture).toBeDefined();
    expect(countOpaquePixels(picture?.base64 ?? "")).toBe(0);
  });

  it("draws the text a label asks for", () => {
    kitty();
    install();
    const source =
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40"><text x="8" y="28" font-size="24" font-family="sans-serif" fill="#ffffff">Canvas</text></svg>';
    const lines = renderReply(reply(`\`\`\`svg\n${source}\n\`\`\``), 80);
    const [picture] = pictures(lines);
    expect(picture).toBeDefined();
    expect(countOpaquePixels(picture?.base64 ?? "")).toBeGreaterThan(100);
  });
});

describe("the size of a picture", () => {
  it("is no wider than the content width, and never wider than 100 columns", () => {
    kitty();
    install();
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="200"><rect width="800" height="200" fill="#3355ff"/></svg>`;
    const narrow = pictures(renderReply(reply(`\`\`\`svg\n${source}\n\`\`\``), 40))[0];
    const wide = pictures(renderReply(reply(`\`\`\`svg\n${source}\n\`\`\``), 200))[0];
    expect(control(narrow?.controls ?? "", "c")).toBeLessThanOrEqual(40);
    expect(control(wide?.controls ?? "", "c")).toBe(100);
  });

  it("is no taller than 30 rows", () => {
    kitty();
    install();
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="2000"><rect width="100" height="2000" fill="#3355ff"/></svg>`;
    const [picture] = pictures(renderReply(reply(`\`\`\`svg\n${source}\n\`\`\``), 200));
    expect(control(picture?.controls ?? "", "r")).toBeLessThanOrEqual(30);
  });

  it("keeps the blank line pi draws between the picture and the text after it", () => {
    kitty();
    install();
    const drawn = `A diagram:\n\n\`\`\`svg\n${BLUE}\n\`\`\`\n\nDone.`;
    const lines = renderReply(reply(drawn), 100);
    expect(rowsBelowPicture(lines).slice(0, 2)).toEqual(["", "Done."]);
  });

  it("is drawn again at the new size when the width changes", () => {
    kitty();
    install();
    prepareTheme();
    // One component rendered at two widths, as a terminal resize does.
    const component = new AssistantMessageComponent(
      reply(`\`\`\`svg\n${BLUE}\n\`\`\``) as never,
      false,
      getMarkdownTheme(),
      "Thinking...",
      1,
      [],
    );
    const before = control(pictures(component.render(160))[0]?.controls ?? "", "c") ?? 0;
    const after = control(pictures(component.render(50))[0]?.controls ?? "", "c") ?? 0;
    expect(before).toBe(100);
    expect(after).toBeLessThanOrEqual(50);
  });
});
