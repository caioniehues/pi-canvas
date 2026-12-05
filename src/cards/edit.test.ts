import { describe, expect, it } from "vitest";
import {
  draw,
  loadCards,
  newRow,
  plain,
  preparePiTheme,
  running,
  settled,
} from "./test-support.ts";

const edit = loadCards().card("edit");

preparePiTheme();

// pi's display diff: context rows carry their line number, changed rows their sign and new number.
const DIFF = [
  "  87 const offset = 1;",
  "-88 const limit = 2000;",
  "+88 const limit = 4000;",
  "+89 const extra = true;",
  "  90 return;",
].join("\n");

describe("edit card", () => {
  it("previews the replacements from the arguments while they stream", () => {
    const row = newRow({
      path: "/project/src/read.ts",
      edits: [{ oldText: "const limit = 2000;", newText: "const limit = 4000;" }],
    });
    const lines = draw(edit, row, 80);
    const drawn = plain(lines);

    expect(drawn.split("\n")[0]).toContain("◌ Edit: src/read.ts");
    expect(drawn).toContain("-const limit = 2000;");
    expect(drawn).toContain("+const limit = 4000;");
    expect(drawn.split("\n").at(-1)).toContain("preview");
  });

  it("keeps previewing the replacements while the call runs", () => {
    const row = running(
      {
        path: "src/read.ts",
        edits: [{ oldText: "const limit = 2000;", newText: "const limit = 4000;" }],
      },
      "replacing",
    );
    const rows = plain(draw(edit, row, 80)).split("\n");

    expect(rows[0]).toMatch(/^ ╭─── [⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] Edit: src\/read\.ts ─+╮$/);
    expect(rows.join("\n")).toContain("+const limit = 4000;");
  });

  it("draws pi's diff with the added and removed counts in the header", () => {
    const row = settled(
      { path: "src/read.ts", edits: [] },
      "Successfully replaced 1 block(s) in src/read.ts.",
      { details: { diff: DIFF, patch: "" } },
    );
    const rows = plain(draw(edit, row, 80)).split("\n");

    expect(rows[0]).toContain("✔ Edit: src/read.ts ⟨+2/-1⟩");
    expect(rows.join("\n")).toContain("+88 const limit = 4000;");
    expect(rows.join("\n")).not.toContain("Successfully");
    expect(rows.join("\n")).not.toContain("preview");
  });

  it("keeps 12 diff rows collapsed and the whole diff once expanded", () => {
    const big = Array.from({ length: 20 }, (_, index) => `+${index + 1} added ${index + 1}`);
    const row = settled({ path: "a.ts", edits: [] }, "replaced", {
      details: { diff: big.join("\n") },
    });

    const collapsed = plain(draw(edit, row, 80));
    expect(collapsed).toContain("… 8 more lines (ctrl+o to expand)");
    expect(collapsed).not.toContain("added 20");

    row.expanded = true;
    const expanded = plain(draw(edit, row, 80));
    expect(expanded).toContain("added 20");
    expect(expanded).not.toContain("more lines");
  });

  it("shows why an edit failed", () => {
    const row = settled({ path: "a.ts", edits: [] }, "Could not find the exact text in a.ts.", {
      isError: true,
    });
    const drawn = plain(draw(edit, row, 80));

    expect(drawn.split("\n")[0]).toContain("✘ Edit: a.ts");
    expect(drawn).toContain("Could not find the exact text");
  });
});
