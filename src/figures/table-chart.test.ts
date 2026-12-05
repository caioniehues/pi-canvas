/**
 * Table charts: a Markdown table of numbers gets a chart after it once the reply is complete.
 *
 * Seam A: a real pi `AssistantMessageComponent` with canvas installed, rendered to the lines a user reads.
 */
import { AssistantMessageComponent, getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import {
  countOpaquePixels,
  type Loaded,
  fakePi,
  kitty,
  noImages,
  pictureLines,
  pictures,
  plain,
  prepareTheme,
  renderReply,
  reply,
  rowsBelowPicture,
  setExpanded,
} from "../test-support.ts";

const TABLE = [
  "| Day | Requests |",
  "| --- | --- |",
  "| Mon | 12 |",
  "| Tue | 30 |",
  "| Wed | 41 |",
].join("\n");

let loaded: Loaded | undefined;

function install(): void {
  loaded = fakePi();
  makeFigures()(loaded.api);
}

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
});

/** The lines pi draws for a message on its own, with no hook bound, then with canvas installed. */
function piDrawingAndCanvasDrawing(text: string): {
  pi: readonly string[];
  canvas: readonly string[];
} {
  prepareTheme();
  const pi = plain(renderReply(reply(text), 100));
  install();
  return { pi, canvas: plain(renderReply(reply(text), 100)) };
}

/** A reply component the test can update as the reply streams. */
function streaming(text: string): AssistantMessageComponent {
  prepareTheme();
  const component = new AssistantMessageComponent(
    undefined,
    false,
    getMarkdownTheme(),
    "Thinking...",
    1,
    [],
  );
  component.updateContent(reply(text) as never, true);
  return component;
}

describe("a table of numbers in an assistant reply", () => {
  it("draws the table and then a picture once the reply is complete", () => {
    kitty();
    install();
    const lines = renderReply(reply(`Here:\n\n${TABLE}\n\nDone.`), 100);
    expect(pictureLines(lines)).toHaveLength(1);
    const drawn = plain(lines);
    const header = drawn.findIndex((line) => line.includes("Requests"));
    const picture = lines.findIndex((line) => pictureLines([line]).length > 0);
    expect(header).toBeGreaterThan(-1);
    expect(picture).toBeGreaterThan(header);
    expect(drawn.join("\n")).toContain("Wed");
    expect(drawn.join("\n")).toContain("Done.");
  });

  it("draws only the table while the reply is still streaming", () => {
    kitty();
    install();
    const component = streaming(`Here:\n\n${TABLE}`);
    const whileGrowing = component.render(100);
    expect(pictureLines(whileGrowing)).toHaveLength(0);
    expect(plain(whileGrowing).join("\n")).toContain("Wed");
    // The reply ends: the chart appears, below the table.
    component.updateContent(reply(`Here:\n\n${TABLE}\n\nDone.`) as never, false);
    const lines = component.render(100);
    expect(pictureLines(lines)).toHaveLength(1);
    expect(lines.findIndex((line) => pictureLines([line]).length > 0)).toBeGreaterThan(
      plain(lines).findIndex((line) => line.includes("Requests")),
    );
  });

  it("draws only the table when the terminal draws no pictures", () => {
    noImages();
    const { pi, canvas } = piDrawingAndCanvasDrawing(`Here:\n\n${TABLE}\n\nDone.`);
    expect(canvas).toEqual(pi);
    expect(canvas.join("\n")).toContain("Requests");
  });

  it("draws a table that does not qualify exactly as pi draws it", () => {
    kitty();
    const plainTable = "| Day | Note |\n| --- | --- |\n| Mon | calm |\n| Tue | busy |";
    const { pi, canvas } = piDrawingAndCanvasDrawing(`Here:\n\n${plainTable}\n\nDone.`);
    expect(canvas).toEqual(pi);
  });
});

describe("the spacing around a Table chart", () => {
  it("keeps the blank line pi draws between the chart and the text after it", () => {
    kitty();
    install();
    const lines = renderReply(reply(`Here:\n\n${TABLE}\n\nDone after the chart.`), 100);
    expect(rowsBelowPicture(lines).slice(0, 2)).toEqual(["", "Done after the chart."]);
  });
});

describe("where the Table chart sits", () => {
  it("draws a chart after each table that qualifies, and none for the others", () => {
    kitty();
    install();
    const words = "| Day | Note |\n| --- | --- |\n| Mon | calm |\n| Tue | busy |";
    const lines = renderReply(reply(`${TABLE}\n\n${words}\n\n${TABLE}\n\nDone.`), 100);
    expect(pictureLines(lines)).toHaveLength(2);
    const drawn = plain(lines);
    const at = (text: string, from = 0) =>
      drawn.findIndex((line, index) => index >= from && line.includes(text));
    const atPicture = lines.flatMap((line, index) =>
      pictureLines([line]).length > 0 ? [index] : [],
    );
    expect(at("Requests")).toBeLessThan(atPicture[0] ?? 0);
    expect(at("calm")).toBeGreaterThan(atPicture[0] ?? 0);
    expect(at("calm")).toBeLessThan(atPicture[1] ?? 0);
    expect(at("Done.")).toBeGreaterThan(atPicture[1] ?? 0);
  });

  it("shows the table below the picture when the reply is expanded", () => {
    kitty();
    install();
    prepareTheme();
    const component = new AssistantMessageComponent(
      undefined,
      false,
      getMarkdownTheme(),
      "Thinking...",
      1,
      [],
    );
    component.updateContent(reply(`Here:\n\n${TABLE}`) as never, false);
    setExpanded(component, true);
    const drawn = plain(component.render(100));
    const picture = component.render(100).findIndex((line) => pictureLines([line]).length > 0);
    const sources = drawn.flatMap((line, index) => (line.includes("Requests") ? [index] : []));
    expect(picture).toBeGreaterThan(-1);
    expect(sources).toHaveLength(2);
    expect(sources[1]).toBeGreaterThan(picture);
  });
});

describe("the picture of a Table chart", () => {
  it("draws the chart, not an empty canvas", () => {
    kitty();
    install();
    const [picture] = pictures(renderReply(reply(TABLE), 100));
    expect(picture).toBeDefined();
    expect(countOpaquePixels(picture?.base64 ?? "")).toBeGreaterThan(1000);
  });

  it("draws a table inside a code fence as code", () => {
    kitty();
    install();
    const fenced = ["```md", TABLE, "```"].join("\n");
    const lines = renderReply(reply(`Here:\n\n${fenced}\n\nDone.`), 100);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("```md");
    expect(plain(lines).join("\n")).toContain("| Wed | 41 |");
  });
});
