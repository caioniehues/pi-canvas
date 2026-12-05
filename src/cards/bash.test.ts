import { visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, fgOf, loadCards, newRow, plain, type Row, text } from "./test-support.ts";

const { card } = loadCards();
const bash = card("bash");

function running(args: unknown, partial?: string): Row {
  const row = newRow(args);
  row.argsComplete = true;
  row.executionStarted = true;
  if (partial !== undefined) row.result = { content: [text(partial)] };
  return row;
}

function settled(
  args: unknown,
  output: string,
  options: { isError?: boolean; durationMs?: number } = {},
): Row {
  const row = newRow(args);
  row.argsComplete = true;
  row.executionStarted = true;
  row.isPartial = false;
  row.isError = options.isError ?? false;
  row.durationMs = options.durationMs;
  row.result = { content: [text(output)] };
  return row;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("bash card", () => {
  it("draws a running call with an accent border, the command, a spinner and a timer", () => {
    const row = running({ command: "make lint", timeout: 120 });
    const lines = draw(bash, row, 60);

    expect(plain(lines).split("\n")).toEqual([
      " ╭─── ⠋ Bash ─────────────────────────────────────────────╮",
      " │ $ make lint                                            │",
      " ╰─── Wall: 0.00s · Timeout: 120s ────────────────────────╯",
    ]);
    expect(lines[0]).toContain(fgOf("accent"));
    for (const line of lines) expect(visibleWidth(line)).toBe(60);
  });

  it("spins and counts time while it runs, and stops once it settles", () => {
    const row = running({ command: "make" });
    draw(bash, row);
    vi.advanceTimersByTime(300);
    expect(row.invalidations).toBe(3);

    const lines = draw(bash, row);
    expect(plain(lines)).toContain("⠸ Bash");
    expect(plain(lines)).toContain("Wall: 0.30s");

    row.isPartial = false;
    row.durationMs = 900;
    row.result = { content: [text("done")] };
    const done = draw(bash, row);
    expect(plain(done)).toContain("✔ Bash");
    expect(plain(done)).toContain("Wall: 0.90s");
    const settledInvalidations = row.invalidations;
    vi.advanceTimersByTime(1_000);
    expect(row.invalidations).toBe(settledInvalidations);
  });

  it("keeps the last 10 output rows, and every row once expanded", () => {
    const output = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`).join("\n");
    const row = settled({ command: "make", timeout: 120 }, output, { durationMs: 600 });
    const collapsed = plain(draw(bash, row, 80));

    expect(collapsed).toContain("├─── Output ─");
    expect(collapsed).toContain("… (20 earlier lines, showing 10 of 30) (ctrl+o to expand)");
    expect(collapsed).toContain("line 30");
    expect(collapsed).not.toContain("line 20");
    expect(collapsed.split("\n").at(-1)).toContain("Wall: 0.60s · Timeout: 120s");

    row.expanded = true;
    const expanded = plain(draw(bash, row, 80));
    for (const number of [1, 15, 30]) expect(expanded).toContain(`line ${number}`);
    expect(expanded).not.toContain("earlier lines");
  });

  it("draws a failed call with a red border and its exit code", () => {
    const row = settled(
      { command: "tsc", timeout: 120 },
      "error TS2339\n\nCommand exited with code 2",
      {
        isError: true,
        durationMs: 5_120,
      },
    );
    const lines = draw(bash, row, 80);
    const drawn = plain(lines);

    expect(drawn.split("\n")[0]).toContain("✘ Bash");
    expect(lines[0]).toContain(fgOf("error"));
    expect(drawn).toContain("error TS2339");
    expect(drawn).not.toContain("Command exited");
    expect(drawn.split("\n").at(-1)).toContain("Wall: 5.12s · Timeout: 120s · Exit: 2");
  });

  it("draws a warning in yellow when the command was aborted", () => {
    const row = settled({ command: "make watch" }, "building\n\nCommand aborted", {
      isError: true,
    });
    const lines = draw(bash, row, 80);
    const drawn = plain(lines);

    expect(drawn.split("\n")[0]).toContain("⚠ Bash");
    expect(lines[0]).toContain(fgOf("warning"));
    expect(drawn).toContain("building");
    expect(drawn.split("\n").at(-1)).toContain("aborted");
  });

  it("moves the facts into the body when they do not fit the bottom border", () => {
    const row = settled({ command: "tsc", timeout: 120 }, "boom\n\nCommand exited with code 2", {
      isError: true,
      durationMs: 5_120,
    });
    const drawn = plain(draw(bash, row, 40));

    expect(drawn).toContain("Wall: 5.12s");
    expect(drawn).toContain("Exit: 2");
    expect(drawn.split("\n").at(-1)).toMatch(/^ ╰─+╯$/);
  });

  it("shows the last frame of a progress bar", () => {
    const row = settled({ command: "make" }, "10%\r50%\r100%\ndone");
    const drawn = plain(draw(bash, row, 80));

    expect(drawn).toContain("100%");
    expect(drawn).not.toContain("10%");
    expect(drawn).toContain("done");
  });
});
