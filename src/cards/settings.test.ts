/**
 * canvas.json decides what the cards entry draws: off keeps pi's own drawing of every tool, the icon mode picks the
 * glyphs, and the exclude list keeps pi's drawing for named tools.
 *
 * Seam B: the renderer `registerToolRenderer` resolves, driven with a row's arguments and result through the harness
 * in `test-support.ts`. Every load owns a throwaway agent directory, so no test reads the user's `canvas.json`.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "../figures/index.ts";
import { fakePi } from "../test-support.ts";
import { setCardGlyphMode } from "./symbols.ts";
import { draw, loadCards, plain, settled } from "./test-support.ts";

afterEach(() => {
  setCardGlyphMode("unicode");
});

/** What pi itself would draw for a tool, when nothing else in the chain draws it. */
function piOwn(label: string): ToolRenderers {
  return { renderCall: () => new Text(label, 0, 0) };
}

/** One settled bash row, as pi reports it after the call. */
function bash(): ReturnType<typeof settled> {
  return settled({ command: "ls" }, "a.ts");
}

describe("cards.enabled", () => {
  it("lets pi draw every tool when cards are off", () => {
    const off = loadCards({ canvas: { cards: { enabled: false } } });
    for (const tool of ["bash", "read", "mcp__perplexity__search", "plain_tool"]) {
      const own = piOwn("pi's own row");
      expect(
        off.renderer(tool, () => own),
        tool,
      ).toBe(own);
      // A tool nothing draws stays pi's default row rather than a Generic card.
      expect(
        off.renderer(tool, () => undefined),
        tool,
      ).toBeUndefined();
    }
  });
});

describe("cards.exclude", () => {
  it("keeps pi's drawing for a named tool and a card for every other tool", () => {
    const load = loadCards({ canvas: { cards: { exclude: ["bash"] } } });
    const own = piOwn("pi's own row");
    expect(load.renderer("bash", () => own)).toBe(own);
    expect(load.renderer("bash", () => undefined)).toBeUndefined();

    const read = load.renderer("read", () => own);
    expect(read).not.toBe(own);
    if (read === undefined) throw new Error("read resolved to no card");
    expect(plain(draw(read, settled({ path: "a.ts" }, "export const a = 1;")))).toContain("Read");
  });
});

describe("cards.icons", () => {
  it("draws each icon mode with its own symbols", () => {
    expect(plain(draw(loadCards().card("bash"), bash()))).toContain("✔");

    const nerd = plain(
      draw(loadCards({ canvas: { cards: { icons: "nerd" } } }).card("bash"), bash()),
    );
    expect(nerd).toContain("\uf00c");
    expect(nerd).not.toContain("✔");

    const ascii = loadCards({ canvas: { cards: { icons: "ascii" } } });
    const drawn = plain(draw(ascii.card("bash"), bash()));
    expect(drawn).toContain("[+]");
    expect(drawn).not.toMatch(/[^\x20-\x7e\n]/);
    const generic = ascii.renderer("plain_tool", () => undefined);
    if (generic === undefined) throw new Error("plain_tool resolved to no card");
    expect(plain(draw(generic, settled({ a: 1 }, '{"a":1}')))).not.toMatch(/[^\x20-\x7e\n]/);
  });
});

describe("a canvas.json that canvas cannot use", () => {
  it("gives one warning and the defaults when a cards value is invalid", async () => {
    const load = loadCards({ canvas: { cards: { enabled: false, icons: "emoji" } } });
    await load.start();
    expect(load.warnings).toHaveLength(1);
    expect(load.warnings[0]).toContain("canvas.json");

    // The defaults are in force: cards draw, and with the unicode set.
    const own = piOwn("pi's own row");
    expect(load.renderer("bash", () => own)).not.toBe(own);
    expect(plain(draw(load.card("bash"), bash()))).toContain("✔");
  });

  it("shows one warning when both entries read the same bad file", async () => {
    const figures = fakePi();
    writeFileSync(
      join(figures.agentDir, "canvas.json"),
      JSON.stringify({ cards: { exclude: "bash" } }),
    );
    makeFigures()(figures.api);
    const cards = loadCards({ agentDir: figures.agentDir });
    await figures.start();
    await cards.start();
    expect([...figures.warnings, ...cards.warnings]).toHaveLength(1);
  });
});
