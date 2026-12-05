import { describe, expect, it } from "vitest";
import { draw, fgOf, loadCards, newRow, plain, running, settled } from "./test-support.ts";

const { card } = loadCards();
const grep = card("grep");

const OUTPUT = [
  "src/a.tsx:18: const [q] = useState();",
  "src/a.tsx-19- return q;",
  "src/b.tsx:27: const [e] = useState(false);",
].join("\n");

describe("grep card", () => {
  it("is one header line while it runs", () => {
    const pending = plain(draw(grep, newRow({ pattern: "useState", path: "src" }), 80)).split("\n");
    expect(pending).toEqual([" ◌ Grep: useState in src"]);

    const rows = plain(
      draw(grep, running({ pattern: "useState", path: "src" }, "src/a.ts"), 80),
    ).split("\n");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/^ [⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] Grep: useState in src$/);
  });

  it("groups the matches under their file names with counts", () => {
    const drawn = plain(
      draw(grep, settled({ pattern: "useState", path: "/project/src" }, OUTPUT), 80),
    );

    expect(drawn.split("\n")).toEqual([
      " ✔ Grep: useState in src 2 matches · 2 files",
      " ├─ src/a.tsx",
      " │  *18│ const [q] = useState();",
      " │   19│ return q;",
      " ├─ src/b.tsx",
      " │  *27│ const [e] = useState(false);",
    ]);
  });

  it("keeps 8 result rows collapsed, counts the hidden matches and shows all once expanded", () => {
    const many = Array.from({ length: 20 }, (_, index) => `f.ts:${index + 1}: hit`).join("\n");
    const row = settled({ pattern: "hit" }, many);

    const collapsed = plain(draw(grep, row, 80));
    expect(collapsed).toContain("└─ … 13 more matches (ctrl+o to expand)");
    expect(collapsed).not.toContain("*20│");

    row.expanded = true;
    const expanded = plain(draw(grep, row, 80));
    expect(expanded).toContain("*20│ hit");
    expect(expanded).not.toContain("more matches");
  });

  it("keeps pi's limit notice and turns the header into a warning", () => {
    const many = Array.from({ length: 20 }, (_, index) => `f.ts:${index + 1}: hit`).join("\n");
    const lines = draw(
      grep,
      settled(
        { pattern: "hit" },
        `${many}\n\n[20 matches limit reached. Use limit=40 for more, or refine pattern]`,
      ),
      80,
    );
    const drawn = plain(lines);

    expect(drawn.split("\n")[0]).toContain("⚠ Grep: hit");
    expect(lines[0]).toContain(fgOf("warning"));
    expect(drawn).toContain("20 matches limit reached");
  });

  it("handles no matches and a failed search", () => {
    expect(plain(draw(grep, settled({ pattern: "zzz" }, "No matches found"), 80))).toBe(
      " ✔ Grep: zzz No matches found",
    );

    const lines = draw(grep, settled({ pattern: "(" }, "regex parse error", { isError: true }), 80);
    expect(plain(lines).split("\n")[0]).toContain("✘ Grep: (");
    expect(plain(lines)).toContain("regex parse error");
    expect(lines[1]).toContain(fgOf("error"));
  });

  it("wraps long rows under the tree rail and the line-number gutter", () => {
    const long = `src/config/a/very/long/path/to/some/file.ts:77: export const value77 = "${"x".repeat(30)}";`;
    const rows = plain(draw(grep, settled({ pattern: "v" }, long), 40)).split("\n");

    expect(rows.slice(1)).toEqual([
      " ├─ src/config/a/very/long/path/to/some",
      " │  /file.ts",
      " │  *77│ export const value77 =",
      ' │     │ "xxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      ' │     │ x";',
    ]);
  });
});
