import { visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, loadCards, newRow, plain, type Row, text } from "./test-support.ts";

const { card } = loadCards();
const mcp = card("mcp__perplexity__search");

/** An MCP row that finished with the given result text. */
function mcpRow(args: unknown, output: string): Row {
  const row = newRow(args);
  row.argsComplete = true;
  row.executionStarted = true;
  row.isPartial = false;
  row.result = { content: [text(output)] };
  return row;
}

/** The body rows of a drawn card, which start with the frame's left border. */
function bodyRows(lines: readonly string[]): string[] {
  return lines.filter((line) => line.startsWith(" │"));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("generic card", () => {
  it("names an MCP tool by server and tool, with its arguments inline in the top border", () => {
    const row = newRow({ query: "pi themes", limit: 5 });
    row.argsComplete = true;
    row.executionStarted = true;
    const lines = plain(draw(mcp, row, 80)).split("\n");

    expect(lines[0]).toMatch(/^ ╭─── ⠋ perplexity › search · query="pi themes", limit=5 ─+╮$/);
  });

  it("draws a JSON result as a tree", () => {
    const sources = Array.from({ length: 10 }, (_, index) => ({
      title: `t${index}`,
      url: `https://example.com/${index}/${"p".repeat(60)}`,
    }));
    const output = JSON.stringify({ answer: "use a theme", sources });
    const drawn = plain(draw(mcp, mcpRow({ query: "x" }, output), 80));

    expect(drawn).toContain('├─ answer: "use a theme"');
    expect(drawn).toContain("└─ sources: [10 items]");
    expect(drawn).toContain("… (ctrl+o to expand)");
  });

  it("shows four lines of a text result collapsed, and every line expanded", () => {
    const output = Array.from({ length: 7 }, (_, index) => `result ${index + 1}`).join("\n");
    const row = mcpRow({ query: "x" }, output);
    const collapsed = plain(draw(mcp, row, 80));

    expect(collapsed).toContain("result 4");
    expect(collapsed).not.toContain("result 5");
    expect(collapsed).toContain("… 3 more lines (ctrl+o to expand)");

    row.expanded = true;
    const expanded = plain(draw(mcp, row, 80));
    for (let number = 1; number <= 7; number++) expect(expanded).toContain(`result ${number}`);
    expect(expanded).not.toContain("more lines");
  });

  it("draws a tool it does not know at render time, as in a resumed session", () => {
    const unknown = card("server_stopped_tool");
    const drawn = plain(draw(unknown, mcpRow({ id: 7 }, '{"ok": true}'), 80));

    expect(drawn.split("\n")[0]).toMatch(/^ ╭─── ✔ server_stopped_tool · id=7 ─+╮$/);
    expect(drawn).toContain("└─ ok: true");
  });

  it("caps a long single-line result to four rows, and shows every row expanded", () => {
    const row = mcpRow({ query: "x" }, "abcdefghij ".repeat(50));
    const collapsed = bodyRows(plain(draw(mcp, row, 40)).split("\n"));

    expect(collapsed).toHaveLength(5);
    expect(collapsed.at(-1)).toContain("more lines (ctrl+o to expand)");

    row.expanded = true;
    const expanded = bodyRows(plain(draw(mcp, row, 40)).split("\n"));
    expect(expanded.length).toBeGreaterThan(5);
    expect(expanded.join("").match(/abcdefghij/g)).toHaveLength(50);
  });

  it("keeps every line at the width it is given, wide characters included", () => {
    const output = JSON.stringify({ text: "你好世界 🚀", nested: { list: [1, 2, 3] } });
    for (const width of [8, 12, 20, 40, 80]) {
      for (const expanded of [false, true]) {
        const row = mcpRow({ query: "你好".repeat(10) }, output);
        row.expanded = expanded;
        const lines = draw(mcp, row, width);
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) expect(visibleWidth(line)).toBe(width);
      }
    }
  });
});
