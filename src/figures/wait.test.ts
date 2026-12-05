/**
 * A Figure waits for pi-fluid's reveal (ADR 0003): while the text above it is not fully shown, the fence stays code.
 *
 * Seam A: a real `AssistantMessageComponent` with canvas installed, and the signal pi-fluid publishes on `globalThis`
 * (`{version: 1, shown(component)}`) faked the way pi-fluid publishes it. Without pi-fluid the signal is absent, and
 * the picture draws as soon as the fence closes.
 */
import { AssistantMessageComponent, getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import {
  type Loaded,
  fakePi,
  kitty,
  pictureLines,
  plain,
  prepareTheme,
  renderReply,
  reply,
} from "../test-support.ts";

const DIAGRAM =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';
const FENCE = "```svg\n" + DIAGRAM + "\n```";
const BAR = `\`\`\`chart
type: bar
data:
Jan -8
Feb 5
\`\`\``;
const ABOVE = "A diagram follows.";

/** pi-fluid's global, where the signal lives. */
const GLOBALS = globalThis as { __piFluid?: unknown };

let loaded: Loaded | undefined;

function install(): void {
  loaded = fakePi();
  makeFigures()(loaded.api);
}

/** Publishes a reveal signal, the way pi-fluid does: `globalThis.__piFluid.reveal`. */
function publish(reveal: unknown): void {
  GLOBALS.__piFluid = { reveal };
}

/** The components the signal was asked about, so a test can check it is asked about the run above the figure. */
function recording(answer: () => boolean): { asked: object[] } {
  const asked: object[] = [];
  publish({
    version: 1,
    shown: (component: object) => {
      asked.push(component);
      return answer();
    },
  });
  return { asked };
}

/** What a pi-tui component draws, as the user reads it. */
function drawn(component: Component): string {
  return plain(component.render(80)).join("\n");
}

/** A reply drawn by pi's own component, so a test can render it again after the signal changes. */
function assistantMessage(text: string): AssistantMessageComponent {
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

afterEach(async () => {
  delete GLOBALS.__piFluid;
  await loaded?.shutdown();
  loaded = undefined;
});

describe("a Figure above text that pi-fluid has not finished showing", () => {
  it("draws the fence as code until the text above is fully shown, and the picture after it", () => {
    kitty();
    install();
    let fullyShown = false;
    const signal = recording(() => fullyShown);
    const component = assistantMessage(`${ABOVE}\n\n${FENCE}`);

    const held = component.render(80);
    expect(pictureLines(held)).toHaveLength(0);
    const code = plain(held).join("\n");
    expect(code).toContain("```svg");
    expect(code).toContain("<rect");
    // The code takes the fence's place: the reply before it is drawn as pi draws it.
    expect(code).toContain(ABOVE);
    // pi-fluid paces the Markdown above the figure, so that is the component the signal is asked about.
    expect(signal.asked.length).toBeGreaterThan(0);
    expect(signal.asked.map((run) => drawn(run as Component)).join("\n")).toContain(ABOVE);

    fullyShown = true;
    const drawnNow = component.render(80);
    expect(pictureLines(drawnNow)).toHaveLength(1);
    expect(plain(drawnNow).join("\n")).not.toContain("```svg");
  });

  it("holds a Chart fence the same way", () => {
    kitty();
    install();
    let fullyShown = false;
    recording(() => fullyShown);
    const component = assistantMessage(`Here:\n\n${BAR}`);

    const held = component.render(100);
    expect(pictureLines(held)).toHaveLength(0);
    expect(plain(held).join("\n")).toContain("```chart");

    fullyShown = true;
    expect(pictureLines(component.render(100))).toHaveLength(1);
  });

  it("does not hold a figure that opens the reply, because no text precedes it", () => {
    kitty();
    install();
    recording(() => false);
    expect(pictureLines(renderReply(reply(`${FENCE}\n\nDone.`), 80))).toHaveLength(1);
  });
});

describe("a Figure with no reveal signal", () => {
  it("draws the picture as soon as the fence closes when pi-fluid publishes nothing", () => {
    kitty();
    install();
    expect(GLOBALS.__piFluid).toBeUndefined();
    const lines = renderReply(reply(`${ABOVE}\n\n${FENCE}`), 80);
    expect(pictureLines(lines)).toHaveLength(1);
    expect(plain(lines).join("\n")).toContain(ABOVE);
  });

  it("treats a signal canvas does not understand as absent", () => {
    kitty();
    install();
    const malformed: readonly (readonly [string, unknown])[] = [
      ["a version canvas does not know", { version: 2, shown: () => false }],
      ["no shown function", { version: 1 }],
      ["a shown that is not a function", { version: 1, shown: "no" }],
      [
        "a signal that throws",
        {
          version: 1,
          shown: () => {
            throw new Error("no");
          },
        },
      ],
      ["a reveal that is not an object", "yes"],
      ["a null reveal", null],
    ];
    for (const [name, reveal] of malformed) {
      publish(reveal);
      expect(pictureLines(renderReply(reply(`${ABOVE}\n\n${FENCE}`), 80)), name).toHaveLength(1);
    }
  });
});
