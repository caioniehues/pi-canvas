import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { AssistantMessageComponent, getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { makeFigures } from "./index.ts";
import {
  fakePi,
  type Loaded,
  kitty,
  pictures,
  noImages,
  pictureLines,
  plain,
  prepareTheme,
  renderReply,
  reply,
  useImageTranscoder,
} from "../test-support.ts";
import { countOpaquePixels, pixelAt } from "./png-probe.ts";

/** The pictures committed beside this test, which stand for the files a reply points at. */
const FIXTURES = fileURLToPath(new URL("./fixtures/", import.meta.url));

let loaded: Loaded | undefined;

function install(options: { cwd?: string } = {}): void {
  loaded = fakePi(options);
  makeFigures()(loaded.api);
}

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
});

describe("a Markdown image whose target is a file on this machine", () => {
  it("draws a picture in place of an image whose absolute path names a PNG", () => {
    kitty();
    install();
    const lines = renderReply(
      reply(`A plot:\n\n![alt text](<${join(FIXTURES, "plot.png")}>)\n\nDone.`),
      80,
    );
    expect(pictureLines(lines)).toHaveLength(1);
    const drawn = plain(lines).join("\n");
    expect(drawn).toContain("A plot:");
    expect(drawn).toContain("Done.");
    expect(drawn).not.toContain("alt text");
  });

  it("draws a picture in place of an image whose path is relative to the working directory", async () => {
    kitty();
    install({ cwd: FIXTURES });
    await loaded?.start();
    const lines = renderReply(reply(`![alt text](plot.png)`), 80);
    expect(pictureLines(lines)).toHaveLength(1);
  });

  it.each(["plot.jpg", "plot.gif", "plot.webp"])("draws a picture for a %s file", (file) => {
    kitty();
    useImageTranscoder();
    install();
    const lines = renderReply(reply(`![alt text](${join(FIXTURES, file)})`), 80);
    expect(pictureLines(lines)).toHaveLength(1);
    const [picture] = pictures(lines);
    expect(countOpaquePixels(picture?.base64 ?? "")).toBeGreaterThan(0);
  });

  it("draws the picture when the image line completes while the reply streams", () => {
    kitty();
    install();
    prepareTheme();
    const partial = `Look:\n\n![alt text](${join(FIXTURES, "plot.png")}`;
    const component = new AssistantMessageComponent(
      reply(partial) as never,
      false,
      getMarkdownTheme(),
      "Thinking...",
      1,
      [],
    );
    component.updateContent(reply(partial) as never, true);
    expect(pictureLines(component.render(80))).toHaveLength(0);
    component.updateContent(reply(`${partial})`) as never, true);
    expect(pictureLines(component.render(80))).toHaveLength(1);
  });

  it("draws each image where it stands when a reply holds several", () => {
    kitty();
    install();
    const first = join(FIXTURES, "plot.png");
    const second = join(FIXTURES, "plot.jpg");
    useImageTranscoder();
    const lines = renderReply(reply(`![one](${first})\n\nMiddle.\n\n![two](${second})`), 80);
    expect(pictureLines(lines)).toHaveLength(2);
    const drawn = plain(lines);
    const at = (text: string) => drawn.findIndex((line) => line.includes(text));
    const firstPicture = lines.findIndex((line) => line.includes("\x1b_G"));
    const secondPicture = lines.findIndex(
      (line, index) => index > firstPicture && line.includes("\x1b_G"),
    );
    expect(at("Middle.")).toBeGreaterThan(firstPicture);
    expect(at("Middle.")).toBeLessThan(secondPicture);
  });

  it("shows a GIF's first frame", () => {
    kitty();
    useImageTranscoder();
    install();
    const [picture] = pictures(
      renderReply(reply(`![alt text](${join(FIXTURES, "two-frames.gif")})`), 80),
    );
    // The two frames are red and green, in that order.
    expect(pixelAt(picture?.base64 ?? "", 0, 0)).toEqual([255, 0, 0, 255]);
  });
});

/** The reply's lines with one image beside a line of prose, and the refusal lines they hold. */
function refusalLines(target: string): readonly string[] {
  kitty();
  install();
  const lines = plain(renderReply(reply(`A plot:\n\n![alt text](${target})\n\nDone.`), 120));
  expect(pictureLines(lines)).toHaveLength(0);
  expect(lines.join("\n")).toContain("alt text");
  return lines.filter((line) => line.includes("image: "));
}

describe("an image that cannot become a picture", () => {
  /** The files a refusal points at: one too big, one missing, and one that is not an image at all. */
  const temp = mkdtempSync(join(tmpdir(), "canvas-images-"));
  const tooBig = join(temp, "too-big.png");
  const missing = join(temp, "missing.png");
  const notAnImage = join(temp, "notes.png");

  beforeAll(() => {
    writeFileSync(tooBig, Buffer.alloc(10 * 1024 * 1024 + 1));
    writeFileSync(notAnImage, "these are words, not pixels\n");
  });

  afterAll(() => {
    rmSync(temp, { recursive: true, force: true });
  });

  it("shows the Markdown and one line when the file is over 10 MB", () => {
    expect(refusalLines(tooBig)).toEqual([expect.stringContaining("10 MB limit")]);
  });

  it("shows the Markdown and one line when the file does not exist", () => {
    expect(refusalLines(missing)).toEqual([expect.stringContaining("does not exist")]);
  });

  it("shows the Markdown and one line when the file is not an image", () => {
    expect(refusalLines(notAnImage)).toEqual([
      expect.stringContaining("not a PNG, JPEG, GIF or WebP image"),
    ]);
  });
});

describe("an image that is not a file on this machine", () => {
  it("draws an http image as a link and fetches nothing", () => {
    kitty();
    install();
    const fetch = vi.spyOn(globalThis, "fetch");
    const lines = plain(renderReply(reply("![plot](https://example.com/plot.png)"), 100));
    expect(pictureLines(lines)).toHaveLength(0);
    const drawn = lines.join("\n");
    expect(drawn).toContain("plot");
    expect(drawn).toContain("https://example.com/plot.png");
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });

  it("keeps an image inside an unfinished code fence as code while the reply streams", () => {
    kitty();
    install();
    const fence = `\u0060\u0060\u0060js\n![alt text](${join(FIXTURES, "plot.png")})`;
    const lines = plain(renderReply(reply(fence), 120));
    expect(pictureLines(lines)).toHaveLength(0);
    expect(lines.join("\n")).toContain("```js");
  });

  it("leaves an image line inside a code fence as code", () => {
    kitty();
    install();
    const fence = `\u0060\u0060\u0060js\n![alt text](${join(FIXTURES, "plot.png")})\n\u0060\u0060\u0060`;
    const lines = plain(renderReply(reply(fence), 80));
    expect(pictureLines(lines)).toHaveLength(0);
    // pi draws the fence as code; the long path wraps, so the fence marker is what proves it.
    expect(lines.join("\n")).toContain("```js");
    expect(lines.join("\n")).not.toContain("Image:");
  });
});

describe("a terminal that draws no pictures", () => {
  it("shows a one-line label with the file name, size and dimensions", () => {
    noImages();
    install();
    const lines = plain(
      renderReply(reply(`A plot:\n\n![alt text](${join(FIXTURES, "plot.png")})`), 80),
    );
    expect(pictureLines(lines)).toHaveLength(0);
    const drawn = lines.join("\n");
    expect(drawn).toContain("plot.png");
    expect(drawn).toContain("218 B");
    expect(drawn).toContain("120x60");
    expect(drawn).not.toContain("alt text");
  });
});
