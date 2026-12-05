/**
 * Expanding a Figure: pi's own toggle shows the source below each picture, and toggling again hides it.
 *
 * Seam A: a real `AssistantMessageComponent` with canvas installed, driven the way `InteractiveMode.setToolsExpanded`
 * drives every chat child (`typeof child.setExpanded === "function"`).
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AssistantMessageComponent, getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import { type FiguresHook, bindFigures } from "./patch.ts";
import {
  type Loaded,
  fakePi,
  kitty,
  pictureLines,
  plain,
  prepareTheme,
  reply,
  setExpanded,
} from "../test-support.ts";

const FIXTURES = fileURLToPath(new URL("./fixtures/", import.meta.url));
const DIAGRAM =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';
const FENCE = "```svg\n" + DIAGRAM + "\n```";

let loaded: Loaded | undefined;
let unbind: (() => void) | undefined;

function install(options: { readonly expanded?: () => boolean } = {}): void {
  loaded = fakePi(options);
  makeFigures()(loaded.api);
}

afterEach(async () => {
  unbind?.();
  unbind = undefined;
  await loaded?.shutdown();
  loaded = undefined;
});

/** A reply drawn by pi's own component, so the test can expand it the way pi does. */
function component(text: string): AssistantMessageComponent {
  prepareTheme();
  return new AssistantMessageComponent(
    reply(text) as never,
    false,
    getMarkdownTheme(),
    "Thinking...",
    1,
    [],
  );
}

/** Where a piece of drawn text sits, and where the picture sits, in one render. */
function positions(lines: readonly string[]): { picture: number; code: number; before: number } {
  const picture = lines.findIndex((line) => pictureLines([line]).length > 0);
  const text = plain(lines);
  return {
    picture,
    code: text.findIndex((line) => line.includes("<rect")),
    before: text.findIndex((line) => line.includes("A diagram:")),
  };
}

describe("an expanded Figure", () => {
  it("draws its picture and then its code", () => {
    kitty();
    install();
    const drawn = component(`A diagram:\n\n${FENCE}\n\nDone.`);
    setExpanded(drawn, true);
    const lines = drawn.render(120);
    const at = positions(lines);
    expect(pictureLines(lines)).toHaveLength(1);
    expect(at.before).toBeGreaterThan(-1);
    expect(at.picture).toBeGreaterThan(at.before);
    expect(at.code).toBeGreaterThan(at.picture);
    expect(plain(lines).join("\n")).toContain("Done.");
  });

  it("draws only the picture when collapsed", () => {
    kitty();
    install();
    const lines = component(`A diagram:\n\n${FENCE}\n\nDone.`).render(120);
    expect(pictureLines(lines)).toHaveLength(1);
    const drawn = plain(lines).join("\n");
    expect(drawn).not.toContain("<rect");
    expect(drawn).not.toContain("```svg");
  });

  it("hides the code again when pi toggles the output back", () => {
    kitty();
    install();
    const drawn = component(`A diagram:\n\n${FENCE}`);
    setExpanded(drawn, true);
    expect(plain(drawn.render(120)).join("\n")).toContain("<rect");
    setExpanded(drawn, false);
    const lines = drawn.render(120);
    expect(pictureLines(lines)).toHaveLength(1);
    expect(plain(lines).join("\n")).not.toContain("<rect");
  });

  it("follows pi's expansion state, so pi's own keybinding drives it", async () => {
    kitty();
    let expanded = false;
    install({ expanded: () => expanded });
    await loaded?.start();
    const drawn = component(`A diagram:\n\n${FENCE}`);
    expect(typeof (drawn as unknown as { setExpanded?: unknown }).setExpanded).toBe("function");
    expect(plain(drawn.render(120)).join("\n")).not.toContain("<rect");
    // pi's Ctrl+O handler flips its own state and calls setExpanded on every chat child.
    expanded = true;
    setExpanded(drawn, true);
    expect(plain(drawn.render(120)).join("\n")).toContain("<rect");
    expect(plain(drawn.render(120)).join("\n")).not.toContain("ctrl+o");
    // A reply that starts after the toggle reads pi's state too, without canvas keeping a key of its own.
    const later = component(`A diagram:\n\n${FENCE}`);
    expect(plain(later.render(120)).join("\n")).toContain("<rect");
  });

  it("draws the path as the source of a Local image", () => {
    kitty();
    install();
    const file = join(FIXTURES, "plot.png");
    const image = `![alt text](${file})`;
    const drawn = component(`A plot:\n\n${image}`);
    expect(plain(drawn.render(120)).join("\n")).not.toContain("plot.png");
    setExpanded(drawn, true);
    const lines = drawn.render(120);
    expect(pictureLines(lines)).toHaveLength(1);
    const text = plain(lines).join("\n");
    expect(text).toContain(file);
    // The path a user can copy, not the whole Markdown line the model wrote.
    expect(text).not.toContain("![alt text]");
    expect(text.indexOf("A plot:")).toBeLessThan(text.indexOf(file));
  });

  it("draws the source a new Figure kind carries", () => {
    kitty();
    install();
    // Stands in for a later ticket's Figure: the patch draws whatever source the figure carries.
    const chart: FiguresHook = {
      segments: () => [
        {
          kind: "figure",
          key: "chart",
          source: "```chart\ntype: bar\nCPU 42\n```",
          create: () => new Text("[a chart picture]"),
        },
      ],
    };
    unbind = bindFigures(chart);
    const drawn = component("A chart:");
    setExpanded(drawn, true);
    const text = plain(drawn.render(120)).join("\n");
    expect(text).toContain("[a chart picture]");
    expect(text).toContain("type: bar");
    expect(text).toContain("CPU 42");
    expect(text.indexOf("[a chart picture]")).toBeLessThan(text.indexOf("type: bar"));
  });
});
