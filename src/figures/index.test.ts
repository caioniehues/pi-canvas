import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import {
  fakePi,
  type Loaded,
  kitty,
  noImages,
  pictureLines,
  plain,
  renderReply,
  reply,
} from "../test-support.ts";

const DIAGRAM =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';
const FENCE = "```svg\n" + DIAGRAM + "\n```";

let loaded: Loaded | undefined;

function install(): void {
  loaded = fakePi();
  makeFigures()(loaded.api);
}

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
});

describe("an SVG fence in an assistant reply", () => {
  it("draws one Kitty picture in place of the fence", () => {
    kitty();
    install();
    const lines = renderReply(reply(`A diagram:\n\n${FENCE}\n\nDone.`), 80);
    expect(pictureLines(lines)).toHaveLength(1);
    const drawn = plain(lines).join("\n");
    expect(drawn).not.toContain("<svg");
    expect(drawn).not.toContain("```svg");
    expect(drawn).toContain("A diagram:");
    expect(drawn).toContain("Done.");
  });

  it("keeps the fence as code when the terminal draws no pictures", () => {
    noImages();
    install();
    const drawn = plain(renderReply(reply(`A diagram:\n\n${FENCE}\n\nDone.`), 80)).join("\n");
    expect(drawn).toContain("```svg");
    expect(drawn).toContain("<rect");
  });

  it("keeps an unfinished fence as code while the reply streams", () => {
    kitty();
    install();
    const lines = renderReply(reply(`A diagram:\n\n\`\`\`svg\n${DIAGRAM}`), 80);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("```svg");
  });
});
