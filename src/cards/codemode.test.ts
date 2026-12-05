import { describe, expect, it } from "vitest";
import {
  draw,
  loadCards,
  plain,
  preparePiTheme,
  running,
  settled,
  type SettledOptions,
  text,
} from "./test-support.ts";

const { card, emit } = loadCards();
const codemode = card("codemode");

preparePiTheme();

/** A finished script: pi sends the header as one text block and the output as the next. */
function finished(
  code: string,
  output: string,
  options: SettledOptions = {},
): ReturnType<typeof settled> {
  const row = settled({ code }, "", options);
  row.result = {
    content: [
      text("Script completed\nWall time 0.0 seconds\nOutput:\n"),
      ...(output ? [text(output)] : []),
    ],
  };
  return row;
}

/** The body rows of a drawn card, which start with the frame's left border. */
function bodyRows(lines: readonly string[]): string[] {
  return plain(lines)
    .split("\n")
    .filter((line) => line.startsWith(" │"));
}

describe("codemode card", () => {
  it("shows the script's opening comment as the title", () => {
    const row = finished("// Raise the retry limits\nconst limit = 3;", "done");
    const lines = plain(draw(codemode, row, 80)).split("\n");

    expect(lines[0]).toContain("✔ Codemode: Raise the retry limits");
    expect(bodyRows(draw(codemode, row, 80)).some((line) => line.startsWith(" │ done"))).toBe(true);
  });

  it("draws one row per started nested call while the script runs, updated as events arrive", async () => {
    const row = running({ code: "// Raise the retry limits\nawait tools.bash('make')" });
    await emit("tool_execution_start", {
      type: "tool_execution_start",
      toolCallId: "call-1/1",
      toolName: "bash",
      args: { command: "make lint" },
      parentToolCallId: "call-1",
    });
    await emit("tool_execution_update", {
      type: "tool_execution_update",
      toolCallId: "call-1/1",
      toolName: "bash",
      args: { command: "make lint" },
      partialResult: { content: [text("compiling\nlinking")] },
      parentToolCallId: "call-1",
    });
    const live = plain(draw(codemode, row, 80));

    expect(live).toContain("$ make lint");
    expect(live).toContain("linking");
    expect(live).toMatch(
      /[\u280b\u2819\u2839\u2838\u283c\u2834\u2826\u2827\u2807\u280f] \$ make lint/,
    );

    await emit("tool_execution_end", {
      type: "tool_execution_end",
      toolCallId: "call-1/1",
      toolName: "bash",
      result: { content: [text("ok")] },
      isError: false,
      durationMs: 176,
      parentToolCallId: "call-1",
    });
    const ended = plain(draw(codemode, row, 80));

    expect(ended).toContain("$ make lint");
    expect(ended).toContain("176ms");
  });
});
