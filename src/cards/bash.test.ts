import { visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, fgOf, loadCards, newRow, plain, type Row, text } from "./test-support.ts";

const resolve = loadCards();
const bash = resolve("bash");

function running(args: unknown, partial?: string): Row {
  const row = newRow(args);
  row.argsComplete = true;
  row.executionStarted = true;
  if (partial !== undefined) row.result = { content: [text(partial)] };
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
});
