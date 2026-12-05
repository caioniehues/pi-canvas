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

  it("leaves a tool that nothing draws to pi", () => {
    expect(renderer("plain_tool", () => undefined)).toBeUndefined();
  });
});
