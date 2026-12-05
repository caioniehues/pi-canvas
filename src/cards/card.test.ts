import { visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it } from "vitest";
import { setCardGlyphMode } from "./symbols.ts";
import { bgOf, draw, fgOf, loadCards, newRow, plain, type Row, text } from "./test-support.ts";

const bash = loadCards().card("bash");

function finished(args: unknown, output: string, options: { expanded?: boolean } = {}): Row {
  const row = newRow(args);
  row.argsComplete = true;
  row.executionStarted = true;
  row.isPartial = false;
  row.durationMs = 600;
  row.expanded = options.expanded ?? false;
  row.result = { content: [text(output)] };
  return row;
}

afterEach(() => {
  setCardGlyphMode("unicode");
});

describe("the card every tool shares", () => {
  it("draws a pending call while its arguments stream", () => {
    const row = newRow({ command: "ls -la" });
    const lines = draw(bash, row, 60);

    expect(plain(lines).split("\n")[0]).toMatch(/^ ╭─── ◌ Bash ─+╮$/);
    expect(plain(lines)).toContain("$ ls -la");
    expect(plain(lines)).not.toContain("Wall:");
    expect(row.invalidations).toBe(0);
  });

  it("keeps every line at the width it is given, including with wide characters", () => {
    const cases: [unknown, string, boolean][] = [
      [{ command: "echo 你好世界" }, "你好世界 🚀\n中文输出行", false],
      [{ command: `echo ${"verylongtoken".repeat(6)}`, timeout: 30 }, "", false],
      [{ command: "make", timeout: 123456789 }, "ｆｕｌｌｗｉｄｔｈ", true],
      [{ command: "ls" }, Array.from({ length: 20 }, () => "🚀 output 🚀").join("\n"), true],
    ];
    for (const [args, output, expanded] of cases) {
      for (const width of [8, 12, 20, 40, 60, 100]) {
        const lines = draw(bash, finished(args, output, { expanded }), width);
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) expect(visibleWidth(line)).toBe(width);
      }
    }
  });

  it("insets the card by pi's outputPad", () => {
    const padded = newRow({ command: "ls" });
    padded.outputPad = 2;
    const lines = draw(bash, padded, 60);
    expect(plain(lines).split("\n")[0]).toMatch(/^ {2}╭/);
    for (const line of lines) expect(visibleWidth(line)).toBe(60);

    const flush = newRow({ command: "ls" });
    flush.outputPad = 0;
    expect(plain(draw(bash, flush, 60)).split("\n")[0]).toMatch(/^╭/);
  });

  it("paints the border and the background from the theme on both sides of a call", () => {
    const running = newRow({ command: "ls" });
    running.executionStarted = true;
    const live = draw(bash, running, 60);

    expect(live[0]).toContain(fgOf("accent"));
    expect(live[0]).toContain(bgOf("toolPendingBg"));

    const done = draw(bash, finished({ command: "ls" }, "a.ts"), 60);
    expect(done[0]).toContain(fgOf("dim"));
    expect(done[0]).toContain(bgOf("toolSuccessBg"));
  });

  it("draws every line again at a new width", () => {
    const row = finished({ command: "ls" }, "a.ts");
    draw(bash, row, 40);
    const component = row.callComponent;
    for (const line of draw(bash, row, 70)) expect(visibleWidth(line)).toBe(70);
    expect(row.callComponent).toBe(component);
  });

  it("draws a settled card again when the glyph set changes", () => {
    const row = finished({ command: "ls" }, "a.ts");
    const unicode = plain(draw(bash, row, 40));
    expect(unicode).toContain("╭");

    setCardGlyphMode("ascii");
    const ascii = plain(draw(bash, row, 40));
    expect(ascii).toContain("+");
    expect(ascii).not.toContain("╭");
    expect(ascii).not.toMatch(/[^\x20-\x7e\n]/);

    const long = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`).join("\n");
    const collapsed = plain(draw(bash, finished({ command: "ls" }, long), 80));
    expect(collapsed).toContain("... (20 earlier lines, showing 10 of 30) (ctrl+o to expand)");
    expect(collapsed).not.toMatch(/[^\x20-\x7e\n]/);
  });

  it("treats arguments that are not an object as empty", () => {
    expect(plain(draw(bash, newRow("garbage"), 40)).split("\n")[0]).toMatch(/^ ╭─── ◌ Bash ─+╮$/);
  });
});
