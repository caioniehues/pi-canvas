import { describe, expect, it } from "vitest";
import type { ChartSpec } from "./spec.ts";
import { chartText } from "./text-fallback.ts";

const BAR: ChartSpec = {
  kind: "bar",
  title: "Monthly net change",
  labels: ["Jan", "Feb", "Mar"],
  series: [{ name: "", values: [-4, 6, 12] }],
};

describe("the Text fallback of a Chart fence", () => {
  it("draws eight plot rows, a baseline and the labels under it", () => {
    const lines = chartText(BAR, 60);
    // The title, eight plot rows, the baseline and the row labels.
    expect(lines).toHaveLength(11);
    expect(lines[0]).toBe("Monthly net change");
    expect(lines.at(-1)).toContain("Jan");
    expect(lines.at(-1)).toContain("Mar");
    expect(lines.join("\n")).toContain("█");
    expect(lines.join("\n")).toContain("└");
  });

  it("draws a sparkline as one line between its smallest and largest value", () => {
    const lines = chartText(
      {
        kind: "sparkline",
        labels: ["1", "2", "3"],
        series: [{ name: "", values: [1, 2, 3] }],
      },
      40,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]?.startsWith("1 ")).toBe(true);
    expect(lines[0]?.endsWith(" 3")).toBe(true);
    expect(lines[0]).toContain("█");
  });

  it("draws one heatmap row per label, and a key", () => {
    const lines = chartText(
      {
        kind: "heatmap",
        labels: ["Mon", "Tue"],
        series: [],
        heatmap: [
          [1, 2, 3],
          [4, 5, 6],
        ],
      },
      40,
    );
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("Mon");
    expect(lines[1]).toContain("Tue");
    expect(lines[2]).toContain("low → high");
  });

  it("draws one chart per series, under the series name", () => {
    const lines = chartText(
      {
        kind: "bar",
        labels: ["Mon", "Tue"],
        series: [
          { name: "Read", values: [12, 8] },
          { name: "Write", values: [3, 5] },
        ],
      },
      60,
    );
    const text = lines.join("\n");
    expect(text).toContain("Read");
    expect(text).toContain("Write");
    expect(lines.filter((line) => line === "Read")).toHaveLength(1);
    expect(lines.filter((line) => line === "Write")).toHaveLength(1);
  });

  it("draws nothing when the room is too narrow", () => {
    expect(chartText(BAR, 20)).toEqual([]);
  });
});
