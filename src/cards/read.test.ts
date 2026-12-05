import { describe, expect, it } from "vitest";
import {
  draw,
  fgOf,
  loadCards,
  newRow,
  plain,
  preparePiTheme,
  type Row,
  text,
} from "./test-support.ts";
import { highlightCode } from "@earendil-works/pi-coding-agent";

const read = loadCards().card("read");

preparePiTheme();

function running(args: unknown): Row {
  const row = newRow(args);
  row.argsComplete = true;
  row.executionStarted = true;
  return row;
}

function settled(args: unknown, output: string, isError = false): Row {
  const row = running(args);
  row.isPartial = false;
  row.isError = isError;
  row.durationMs = 20;
  row.result = { content: [text(output)] };
  return row;
}

describe("read card", () => {
  it("is one line naming the range while it runs", () => {
    const lines = draw(read, running({ path: "/project/src/a.ts", offset: 437, limit: 12 }), 80);

    expect(plain(lines)).toMatch(/^ [⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] Read: src\/a\.ts:437-448$/);
  });

  it("numbers the lines from the offset and moves pi's notice to the bottom border", () => {
    const row = settled(
      { path: "notes.txt", offset: 9, limit: 2 },
      "nine\nten\n\n[Showing lines 9-10 of 40. Use offset=11 to continue.]",
    );
    const rows = plain(draw(read, row, 80)).split("\n");

    expect(rows[0]).toContain("✔ Read: notes.txt:9-10");
    expect(rows[1]).toContain(" 9 nine");
    expect(rows[2]).toContain("10 ten");
    expect(rows.at(-1)).toContain("Showing lines 9-10 of 40. Use offset=11 to continue.");
    expect(rows.slice(1, -1).join("\n")).not.toContain("Showing lines");
  });

  it("starts from line one when the call gives no offset", () => {
    const rows = plain(draw(read, settled({ path: "a.txt" }, "alpha\nbeta"), 80)).split("\n");

    expect(rows[0]).toContain("✔ Read: a.txt");
    expect(rows[1]).toContain("1 alpha");
    expect(rows[2]).toContain("2 beta");
  });

  it("keeps 12 lines collapsed and every line once expanded", () => {
    const output = Array.from({ length: 40 }, (_, index) => `row ${index + 1}`).join("\n");
    const row = settled({ path: "big.txt" }, output);

    const collapsed = plain(draw(read, row, 80));
    expect(collapsed).toContain("… 28 more lines (ctrl+o to expand)");
    expect(collapsed).not.toContain("row 29");

    row.expanded = true;
    const expanded = plain(draw(read, row, 80));
    expect(expanded).toContain("row 40");
    expect(expanded).not.toContain("more lines");
  });

  it("wraps long lines under the line-number gutter", () => {
    const output = `export const value6 = "xxxx";\nexport const value7 = "${"x".repeat(44)}"; // line 7`;
    const rows = plain(draw(read, settled({ path: "a.txt", offset: 6 }, output), 40)).split("\n");

    expect(rows.slice(1, -1)).toEqual([
      ' │ 6 export const value6 = "xxxx";    │',
      " │ 7 export const value7 =            │",
      ' │   "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx │',
      ' │   xxxxxxxxxxxxx"; // line 7        │',
    ]);
  });

  it("highlights the lines by the file's language", () => {
    const row = settled({ path: "src/a.ts" }, "const answer = 42;");
    const drawn = draw(read, row, 60).join("\n");

    expect(drawn).toContain(
      highlightCode("const answer = 42;", "typescript")[0] ?? "no highlighter",
    );
  });

  it("draws a failed read in red", () => {
    const lines = draw(
      read,
      settled(
        { path: "missing.txt" },
        "ENOENT: no such file or directory, open 'missing.txt'",
        true,
      ),
      80,
    );
    const rows = plain(lines).split("\n");

    expect(rows[0]).toContain("✘ Read: missing.txt");
    expect(lines[0]).toContain(fgOf("error"));
    expect(plain(lines)).toContain("ENOENT");
  });
});
