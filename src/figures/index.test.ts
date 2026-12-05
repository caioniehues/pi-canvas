import {
  AssistantMessageComponent,
  ToolExecutionComponent,
  UserMessageComponent,
  getMarkdownTheme,
} from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import {
  fakePi,
  type Loaded,
  kitty,
  noImages,
  pictureLines,
  plain,
  prepareTheme,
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

  it("draws a tilde fence and an upper-case language the same way", () => {
    kitty();
    install();
    expect(pictureLines(renderReply(reply(`~~~SVG\n${DIAGRAM}\n~~~`), 80))).toHaveLength(1);
    expect(
      pictureLines(renderReply(reply(`\u0060\u0060\u0060svg\n${DIAGRAM}\n\u0060\u0060\u0060`), 80)),
    ).toHaveLength(1);
  });

  it("turns the code into a picture when the closing fence arrives", () => {
    kitty();
    install();
    prepareTheme();
    const component = new AssistantMessageComponent(
      reply(`A diagram:\n\n\u0060\u0060\u0060svg\n${DIAGRAM}`) as never,
      false,
      getMarkdownTheme(),
      "Thinking...",
      1,
      [],
    );
    component.updateContent(
      reply(`A diagram:\n\n\u0060\u0060\u0060svg\n${DIAGRAM}`) as never,
      true,
    );
    expect(pictureLines(component.render(80))).toHaveLength(0);
    // The closing fence, then more text: one picture, and the text after it drawn as pi draws it.
    component.updateContent(reply(`A diagram:\n\n${FENCE}\n\nDone.`) as never, true);
    const lines = component.render(80);
    expect(pictureLines(lines)).toHaveLength(1);
    expect(plain(lines).join("\n")).toContain("Done.");
    component.updateContent(reply(`A diagram:\n\n${FENCE}\n\nDone. And more.`) as never, true);
    expect(pictureLines(component.render(80))).toHaveLength(1);
  });

  it("puts the picture after a thinking block when the reply opens with the fence", () => {
    kitty();
    install();
    const message = {
      role: "assistant",
      content: [
        { type: "thinking", thinking: "Let me draw the plan." },
        { type: "text", text: FENCE },
      ],
    };
    const lines = plain(renderReply(message, 80));
    const picture = lines.findIndex((line) => line.includes("\x1b_G"));
    expect(picture).toBeGreaterThanOrEqual(0);
    expect(lines.findIndex((line) => line.includes("Let me draw the plan."))).toBeLessThan(picture);
  });

  it("puts the picture before the next block when a fence-only block has no run of its own", () => {
    kitty();
    install();
    const message = {
      role: "assistant",
      content: [
        { type: "text", text: FENCE },
        { type: "text", text: "After the picture." },
      ],
    };
    const lines = plain(renderReply(message, 80));
    const picture = lines.findIndex((line) => line.includes("\x1b_G"));
    expect(picture).toBeGreaterThanOrEqual(0);
    expect(lines.findIndex((line) => line.includes("After the picture."))).toBeGreaterThan(picture);
  });

  it("keeps a fence with another language as code", () => {
    kitty();
    install();
    const lines = renderReply(
      reply(`\u0060\u0060\u0060js\nconst a = '<svg/>';\n\u0060\u0060\u0060`),
      80,
    );
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("const a");
  });

  it("draws each fence where it stands when a reply holds several", () => {
    kitty();
    install();
    const message = {
      role: "assistant",
      content: [
        { type: "text", text: `Intro.\n\n${FENCE}\n\nMiddle.` },
        { type: "toolCall", id: "call-1", name: "bash", arguments: { command: "ls" } },
        { type: "text", text: `${FENCE}\n\nEnd.` },
      ],
    };
    const lines = plain(renderReply(message, 80));
    const pictures = lines.flatMap((line, index) => (line.includes("\x1b_G") ? [index] : []));
    expect(pictures).toHaveLength(2);
    const at = (text: string) => lines.findIndex((line) => line.includes(text));
    expect(at("Intro.")).toBeLessThan(pictures[0] ?? 0);
    expect(at("Middle.")).toBeGreaterThan(pictures[0] ?? 0);
    expect(at("Middle.")).toBeLessThan(pictures[1] ?? 0);
    expect(at("End.")).toBeGreaterThan(pictures[1] ?? 0);
  });

  it("keeps an unfinished fence as code while the reply streams", () => {
    kitty();
    install();
    const lines = renderReply(reply(`A diagram:\n\n\`\`\`svg\n${DIAGRAM}`), 80);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("```svg");
  });

  it("draws the fence as code when pi's settings turn images off", async () => {
    kitty();
    const off = fakePi({ settings: { terminal: { showImages: false } } });
    makeFigures()(off.api);
    await off.start();
    const lines = renderReply(reply(`A diagram:\n\n${FENCE}\n\nDone.`), 80);
    expect(pictureLines(lines)).toHaveLength(0);
    const drawn = plain(lines).join("\n");
    expect(drawn).toContain("```svg");
    expect(drawn).toContain("<rect");
    await off.shutdown();

    const on = fakePi({ settings: { terminal: { showImages: true } } });
    makeFigures()(on.api);
    await on.start();
    expect(pictureLines(renderReply(reply(`A diagram:\n\n${FENCE}\n\nDone.`), 80))).toHaveLength(1);
    await on.shutdown();
  });
});

describe("what canvas leaves alone", () => {
  const THINKING = {
    role: "assistant",
    content: [
      { type: "thinking", thinking: `Let me plan.\n\n${FENCE}` },
      { type: "text", text: "Here it is." },
    ],
  };

  /** The lines pi's user message component draws for a request that holds a fence. */
  const userMessage = () =>
    new UserMessageComponent(`My request:\n\n${FENCE}`, getMarkdownTheme()).render(80);

  /** The lines pi's tool execution component draws for a result that holds a fence. */
  const toolResult = () => {
    const component = new ToolExecutionComponent(
      "bash",
      "call-1",
      { command: "cat diagram.svg" },
      undefined,
      undefined,
      { requestRender: () => {} } as never,
      "/tmp",
    );
    component.updateResult({ content: [{ type: "text", text: FENCE }], isError: false });
    return component.render(80);
  };

  it("draws a thinking block with a fence as pi draws it", () => {
    kitty();
    install();
    const lines = renderReply(THINKING, 80);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("<rect");
  });

  it("draws a user message with a fence exactly as pi draws it", () => {
    prepareTheme();
    kitty();
    const before = userMessage();
    install();
    expect(userMessage()).toEqual(before);
    expect(pictureLines(userMessage())).toHaveLength(0);
  });

  it("draws a tool result with a fence exactly as pi draws it", () => {
    prepareTheme();
    kitty();
    const before = toolResult();
    install();
    expect(toolResult()).toEqual(before);
    expect(pictureLines(toolResult())).toHaveLength(0);
  });

  it("keeps the reply's Markdown for the session and the model", () => {
    kitty();
    install();
    const message = reply(`A diagram:\n\n${FENCE}`);
    prepareTheme();
    const component = new AssistantMessageComponent(
      message as never,
      false,
      getMarkdownTheme(),
      "Thinking...",
      1,
      [],
    );
    expect(pictureLines(component.render(80))).toHaveLength(1);
    expect(message.content[0]?.text).toBe(`A diagram:\n\n${FENCE}`);
    // A redraw takes the same message, so a resize or a theme change draws the picture again.
    component.invalidate();
    expect(pictureLines(component.render(80))).toHaveLength(1);
  });
});

describe("loading the extension more than once", () => {
  it("leaves one active patch, so each fence draws one picture", async () => {
    kitty();
    const first = fakePi();
    const second = fakePi();
    makeFigures()(first.api);
    makeFigures()(second.api);
    expect(pictureLines(renderReply(reply(`${FENCE}\n\nand\n\n${FENCE}`), 80))).toHaveLength(2);
    // A reload may shut the old load down after the new one bound: the old disposal must not clear the new hook.
    await first.shutdown();
    expect(pictureLines(renderReply(reply(`${FENCE}\n\nand\n\n${FENCE}`), 80))).toHaveLength(2);
    await second.shutdown();
    expect(pictureLines(renderReply(reply(`${FENCE}\n\nand\n\n${FENCE}`), 80))).toHaveLength(0);
  });
});

describe("when pi's internals change", () => {
  it("draws the reply as pi does and warns once when the image API moved", async () => {
    kitty();
    const broken = fakePi();
    makeFigures({ internals: { Image: undefined as never } })(broken.api);
    await broken.start();
    expect(broken.warnings).toHaveLength(1);
    expect(broken.warnings[0]).toContain("Image");
    const lines = renderReply(reply(`A diagram:\n\n${FENCE}`), 80);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("```svg");
    await broken.shutdown();
  });

  it("draws the reply as pi does and warns once when an image internal moved", async () => {
    kitty();
    const broken = fakePi();
    makeFigures({ internals: { getImageDimensions: undefined as never } })(broken.api);
    await broken.start();
    expect(broken.warnings).toHaveLength(1);
    expect(broken.warnings[0]).toContain("getImageDimensions");
    expect(pictureLines(renderReply(reply(`A diagram:\n\n${FENCE}`), 80))).toHaveLength(0);
    await broken.shutdown();
  });

  it("draws the reply as pi does and warns once when the patched method moved", async () => {
    kitty();
    const broken = fakePi();
    // A pi whose assistant message class no longer has the method canvas patches.
    const moved = { prototype: {} };
    makeFigures({ internals: { AssistantMessageComponent: moved as never } })(broken.api);
    await broken.start();
    expect(broken.warnings).toHaveLength(1);
    expect(broken.warnings[0]).toContain("AssistantMessageComponent");
    const lines = renderReply(reply(`A diagram:\n\n${FENCE}`), 80);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("```svg");
    await broken.shutdown();
  });
});
