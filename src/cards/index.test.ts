import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { draw, loadCards, newRow, plain } from "./test-support.ts";

const { renderer } = loadCards();

describe("the tool renderer canvas registers", () => {
  it("draws bash as a card and ignores what the rest of the chain would draw", () => {
    const piOwn: ToolRenderers = { renderCall: () => new Text("pi's own bash row", 0, 0) };
    const bash = renderer("bash", () => piOwn);
    expect(bash).not.toBe(piOwn);
    expect(bash?.renderShell).toBe("self");
    expect(draw(bash as ToolRenderers, newRow({ command: "ls" })).join("\n")).toContain("Bash");
  });

  it("keeps the drawing of a tool that another extension draws", () => {
    const own: ToolRenderers = { renderCall: () => new Text("another extension's drawing", 0, 0) };
    const resolved = renderer("ask_user_question", () => own);
    expect(resolved).toBe(own);
    if (resolved === undefined) throw new Error("the other extension's renderers were dropped");
    expect(plain(draw(resolved, newRow({ question: "which?" })))).toBe(
      "another extension's drawing",
    );
  });

  it("claims an MCP tool even though pi's MCP support draws it as one plain line", () => {
    const piMcp: ToolRenderers = { renderCall: () => new Text("pi's MCP line", 0, 0) };
    const resolved = renderer("mcp__perplexity__search", () => piMcp);
    expect(resolved).not.toBe(piMcp);
    if (resolved === undefined) throw new Error("the MCP tool resolved to no card");
    expect(plain(draw(resolved, newRow({ query: "x" }))).split("\n")[0]).toContain(
      "perplexity › search",
    );
  });

  it("draws a tool that nothing else draws as a Generic card", () => {
    const resolved = renderer("plain_tool", () => undefined);
    if (resolved === undefined) throw new Error("nothing drew the tool");
    expect(plain(draw(resolved, newRow({ a: 1 }))).split("\n")[0]).toMatch(
      /^ ╭─── ◌ plain_tool · a=1 ─+╮$/,
    );
  });

  it("draws codemode as a Codemode card, not what pi's own codemode renderer draws", () => {
    const piOwn: ToolRenderers = { renderCall: () => new Text("pi's codemode row", 0, 0) };
    const resolved = renderer("codemode", () => piOwn);
    expect(resolved).not.toBe(piOwn);
    if (resolved === undefined) throw new Error("the codemode tool resolved to no card");
    expect(
      plain(draw(resolved, newRow({ code: "// Raise the retry limits" }))).split("\n")[0],
    ).toContain("Codemode: Raise the retry limits");
  });
});
