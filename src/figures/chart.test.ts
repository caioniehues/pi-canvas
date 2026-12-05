import { rgbColor } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import {
  fakePi,
  kitty,
  type Loaded,
  noImages,
  pictureLines,
  pictures,
  plain,
  prepareTheme,
  renderReply,
  reply,
} from "../test-support.ts";
import { countOpaquePixels, hasColor } from "./png-probe.ts";

const BAR = `\`\`\`chart
type: bar
title: Monthly net change
data:
Jan -8
Feb 5
Mar 12
Apr -3
\`\`\``;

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

describe("a Chart fence in an assistant reply", () => {
  it("draws one Kitty picture in place of the fence", () => {
    kitty();
    install();
    const lines = renderReply(reply(`Here:\n\n${BAR}\n\nDone.`), 100);
    expect(pictureLines(lines)).toHaveLength(1);
    const drawn = plain(lines).join("\n");
    expect(drawn).not.toContain("```chart");
    expect(drawn).not.toContain("type: bar");
    expect(drawn).toContain("Here:");
    expect(drawn).toContain("Done.");
  });

  it("draws a Unicode chart when the terminal draws no pictures", () => {
    noImages();
    install();
    const drawn = plain(renderReply(reply(`Here:\n\n${BAR}\n\nDone.`), 100)).join("\n");
    expect(drawn).not.toContain("```chart");
    expect(drawn).not.toContain("type: bar");
    expect(drawn).toContain("Monthly net change");
    expect(drawn).toContain("Jan");
    expect(drawn).toContain("└");
  });

  it("keeps an invalid Chart fence exactly as pi draws it", () => {
    kitty();
    const { pi, canvas } = piDrawingAndCanvasDrawing("```chart\ntype: donut\nJan 5\n```");
    expect(canvas).toEqual(pi);
    expect(canvas.join("\n")).toContain("type: donut");
  });

  it("keeps a Chart fence with a bad row exactly as pi draws it", () => {
    kitty();
    const { pi, canvas } = piDrawingAndCanvasDrawing("```chart\ntype: bar\nJan 5\nFeb lots\n```");
    expect(canvas).toEqual(pi);
    expect(canvas.join("\n")).toContain("Feb lots");
  });

  it("keeps an unfinished Chart fence exactly as pi draws it", () => {
    kitty();
    const { pi, canvas } = piDrawingAndCanvasDrawing("```chart\ntype: bar\nJan 5");
    expect(canvas).toEqual(pi);
    expect(canvas.join("\n")).toContain("```chart");
  });
});

describe("the picture of a Chart fence", () => {
  it("draws the bars in the colors of the session theme", async () => {
    kitty();
    // A light theme with one series color canvas could not have guessed.
    loaded = fakePi({
      theme: {
        appearance: "light",
        colors: {
          text: rgbColor(26, 26, 26),
          muted: rgbColor(92, 92, 102),
          borderMuted: rgbColor(200, 200, 206),
          accent: rgbColor(59, 111, 212),
        },
      },
    });
    makeFigures()(loaded.api);
    await loaded.start();
    const [picture] = pictures(renderReply(reply(BAR), 100));
    expect(hasColor(picture?.base64 ?? "", "#3b6fd4")).toBe(true);
    expect(hasColor(picture?.base64 ?? "", "#7aa2f7")).toBe(false);
  });

  it("draws the bars and the labels, not an empty canvas", () => {
    kitty();
    install();
    const [picture] = pictures(renderReply(reply(BAR), 100));
    expect(picture).toBeDefined();
    expect(countOpaquePixels(picture?.base64 ?? "")).toBeGreaterThan(1000);
  });
});
