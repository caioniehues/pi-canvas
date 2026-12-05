import { highlightCode } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { draw, fgOf, loadCards, preparePiTheme, plain, running, settled } from "./test-support.ts";

const write = loadCards().card("write");

preparePiTheme();

describe("write card", () => {
  it("shows the file, its line count and the start of its content while it runs", () => {
    const content = Array.from({ length: 15 }, (_, index) => `line ${index}`).join("\n");
    const lines = draw(write, running({ path: "/project/out.txt", content }), 80);
    const rows = plain(lines).split("\n");

    expect(rows[0]).toContain("Write: out.txt · 15 lines");
    expect(rows[0]).toMatch(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/);
    expect(rows.join("\n")).toContain("line 0");
    expect(rows.join("\n")).toContain("… 5 more lines (ctrl+o to expand)");
    expect(rows.join("\n")).not.toContain("line 14");
  });

  it("shows every line once expanded", () => {
    const content = Array.from({ length: 15 }, (_, index) => `line ${index}`).join("\n");
    const expanded = plain(draw(write, running({ path: "out.txt", content }), 80));
    expect(expanded).toContain("line 0");

    const row = settled({ path: "out.txt", content }, "Successfully wrote to out.txt", {
      expanded: true,
    });
    const drawn = plain(draw(write, row, 80));
    expect(drawn.split("\n")[0]).toContain("✔ Write: out.txt · 15 lines");
    expect(drawn).toContain("line 14");
    expect(drawn).not.toContain("more lines");
  });

  it("highlights the content by the file's language", () => {
    const drawn = draw(write, running({ path: "a.ts", content: "const answer = 42;" }), 80).join(
      "\n",
    );
    expect(drawn).toContain(highlightCode("const answer = 42;", "typescript")[0] ?? "no grammar");
  });

  it("does not add a blank row for the newline that ends the content", () => {
    const rows = plain(
      draw(write, settled({ path: "out.txt", content: "one\ntwo\n" }, "wrote it"), 40),
    ).split("\n");

    expect(rows).toHaveLength(4);
    expect(rows[3]).toMatch(/^ ╰─+╯$/);
  });

  it("says when the file has no content", () => {
    const drawn = plain(draw(write, settled({ path: "empty.txt", content: "" }, "wrote it"), 80));

    expect(drawn).toContain("(empty)");
    expect(drawn.split("\n")[0]).not.toContain("lines");
  });

  it("draws a failed write in red", () => {
    const lines = draw(
      write,
      settled({ path: "/root/x", content: "a" }, "EACCES: permission denied", { isError: true }),
      80,
    );
    const rows = plain(lines).split("\n");

    expect(rows[0]).toContain("✘ Write: /root/x");
    expect(lines[0]).toContain(fgOf("error"));
    expect(plain(lines)).toContain("EACCES");
  });
});
