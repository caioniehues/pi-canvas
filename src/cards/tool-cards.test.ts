import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { Text, visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it } from "vitest";
import { setCardGlyphMode } from "./symbols.ts";
import {
  draw,
  loadCards,
  newRow,
  plain,
  preparePiTheme,
  running,
  settled,
} from "./test-support.ts";

const { renderer, card } = loadCards();

preparePiTheme();

afterEach(() => {
  setCardGlyphMode("unicode");
});

/** One call of each tool canvas has a card for, with arguments and a result long enough to wrap. */
const CALLS: [string, unknown, string][] = [
  ["bash", { command: `echo ${"c".repeat(120)}` }, `${"o".repeat(200)}\n`.repeat(20)],
  ["read", { path: "src/a.ts", offset: 3 }, `${"export const value = 1; // line\n".repeat(30)}`],
  [
    "edit",
    {
      path: "src/a.ts",
      edits: [{ oldText: "const limit = 2000;", newText: "const limit = 4000;" }],
    },
    "Successfully replaced 1 block(s) in src/a.ts.",
  ],
  ["write", { path: "src/a.ts", content: `${"const line = 1;\n".repeat(20)}` }, "wrote it"],
  ["grep", { pattern: "value", path: "src" }, `${"src/a.ts:7: const value = 1;\n".repeat(20)}`],
  ["find", { pattern: "*.ts" }, `${"src/deep/path/file.ts\n".repeat(20)}`],
  ["ls", { path: "/project/src" }, `${"src/deep/entry/\n".repeat(20)}`],
];

describe("the built-in tool cards", () => {
  it("draws a card for each built-in tool canvas has a card for, not what pi would draw", () => {
    for (const [name, args] of CALLS) {
      const piOwn: ToolRenderers = { renderCall: () => new Text("pi's own row", 0, 0) };
      const resolved = renderer(name, () => piOwn);

      expect(resolved, name).not.toBe(piOwn);
      expect(resolved?.renderShell, name).toBe("self");
      expect(plain(draw(resolved as ToolRenderers, newRow(args), 50)), name).not.toContain(
        "pi's own row",
      );
    }
  });

  it("keeps every card within the width it is given", () => {
    for (const [name, args, output] of CALLS) {
      for (const expanded of [false, true]) {
        for (const width of [8, 20, 40, 80, 120]) {
          const row = settled(args, output, { expanded });
          const lines = draw(card(name), row, width);
          expect(lines.length, `${name} at ${width}`).toBeGreaterThan(0);
          for (const line of lines) expect(visibleWidth(line), `${name} at ${width}`).toBe(width);
        }
      }
    }
  });

  it("draws every card with no character outside ASCII in the ascii glyph set", () => {
    setCardGlyphMode("ascii");
    for (const [name, args, output] of CALLS) {
      const row = settled(args, output);
      expect(plain(draw(card(name), row, 60)), name).not.toMatch(/[^\x20-\x7e\n]/);
      expect(plain(draw(card(name), running(args, output), 60)), name).not.toMatch(
        /[^\x20-\x7e\n]/,
      );
    }
  });
});
