import { describe, expect, it } from "vitest";
import { parseChartFence } from "./parse.ts";

describe("a chart fence in pi-unicode-charts' format", () => {
  it("parses the README example to its data", () => {
    expect(
      parseChartFence(`type: bar
title: Monthly net change
data:
Jan -8
Feb 5
Mar 12
Apr -3`),
    ).toEqual({
      kind: "bar",
      title: "Monthly net change",
      labels: ["Jan", "Feb", "Mar", "Apr"],
      series: [{ name: "", values: [-8, 5, 12, -3] }],
    });
  });

  it("parses histogram as bar", () => {
    expect(parseChartFence("type: histogram\na 1\nb 2")).toEqual({
      kind: "bar",
      labels: ["a", "b"],
      series: [{ name: "", values: [1, 2] }],
    });
  });

  it("parses a bare type word, and bar when the fence names no type", () => {
    expect(parseChartFence("line\na 1\nb 2")?.kind).toBe("line");
    expect(parseChartFence("data:\na 1\nb 2")?.kind).toBe("bar");
  });

  it("reads values separated by whitespace, commas, tabs or pipes", () => {
    const rows = ["Jan 5", "Jan, 5", "Jan\t5", "Jan | 5", "Jan,5"];
    for (const row of rows) {
      expect(parseChartFence(`type: bar\n${row}\nFeb 7`)).toEqual({
        kind: "bar",
        labels: ["Jan", "Feb"],
        series: [{ name: "", values: [5, 7] }],
      });
    }
  });

  it("keeps a label of several words, a percentage and a negative value", () => {
    expect(parseChartFence("type: bar\nMonthly net change -3.5%\nNext 2")).toEqual({
      kind: "bar",
      labels: ["Monthly net change", "Next"],
      series: [{ name: "", values: [-3.5, 2] }],
    });
  });

  it("labels a row that is only a number with its row number", () => {
    expect(parseChartFence("type: bar\n4\n8")).toEqual({
      kind: "bar",
      labels: ["1", "2"],
      series: [{ name: "", values: [4, 8] }],
    });
  });

  it("reads a row of numbers as the points of a sparkline", () => {
    // pi-unicode-charts numbers a sparkline point by its row plus its position in the row.
    expect(parseChartFence("type: sparkline\n1 2 3\n4 5")).toEqual({
      kind: "sparkline",
      labels: ["1", "2", "3", "2", "3"],
      series: [{ name: "", values: [1, 2, 3, 4, 5] }],
    });
  });

  it("reads heatmap rows as one row of cells per label", () => {
    expect(parseChartFence("type: heatmap\nMon 1 2 3\nTue 4 5 6")).toEqual({
      kind: "heatmap",
      labels: ["Mon", "Tue"],
      series: [],
      heatmap: [
        [1, 2, 3],
        [4, 5, 6],
      ],
    });
  });

  it("skips comments, blank lines, the data keyword and the size settings", () => {
    expect(
      parseChartFence(`# a note

type: line
width: 600
x-min: 0
y max: 10
data:
a 1
b 2`),
    ).toEqual({
      kind: "line",
      labels: ["a", "b"],
      series: [{ name: "", values: [1, 2] }],
    });
  });

  it("has no title when the title line is empty", () => {
    expect(parseChartFence("type: bar\ntitle:\na 1")).toEqual({
      kind: "bar",
      labels: ["a"],
      series: [{ name: "", values: [1] }],
    });
  });
});

describe("a chart fence with one value per series", () => {
  it("reads a series line and one value per series on each row", () => {
    expect(
      parseChartFence(`type: bar
series: Read, Write
data:
Mon 12 3
Tue 8 5`),
    ).toEqual({
      kind: "bar",
      labels: ["Mon", "Tue"],
      series: [
        { name: "Read", values: [12, 8] },
        { name: "Write", values: [3, 5] },
      ],
    });
  });

  it("reads a label of several words before the series values", () => {
    expect(parseChartFence("type: line\nseries: A, B\nNorth site 1 2")).toEqual({
      kind: "line",
      labels: ["North site"],
      series: [
        { name: "A", values: [1] },
        { name: "B", values: [2] },
      ],
    });
  });

  it("is invalid when a row holds fewer values than there are series", () => {
    expect(parseChartFence("type: bar\nseries: A, B\nMon 12 3\nTue 8")).toBeUndefined();
  });

  it("is invalid when a row holds a value that is not a number", () => {
    expect(parseChartFence("type: bar\nseries: A, B\nMon 12 3\nTue 8 x")).toBeUndefined();
  });
});

describe("a chart fence whose lines disagree", () => {
  it("is invalid when a heatmap names series", () => {
    expect(parseChartFence("type: heatmap\nseries: A\nMon 1 2")).toBeUndefined();
  });

  it("is invalid when a pie names more than one series", () => {
    expect(parseChartFence("type: pie\nseries: A, B\nRead 60 20")).toBeUndefined();
    expect(parseChartFence("type: pie\nseries: Share\nRead 60")).toMatchObject({
      labels: ["Read"],
    });
  });
});

describe("a pie chart fence", () => {
  it("reads one slice value per row", () => {
    expect(parseChartFence("type: pie\nRead 60\nWrite 40")).toEqual({
      kind: "pie",
      labels: ["Read", "Write"],
      series: [{ name: "", values: [60, 40] }],
    });
  });

  it("is invalid when a slice value is not a number", () => {
    expect(parseChartFence("type: pie\nRead 60\nWrite lots")).toBeUndefined();
  });
});

describe("a chart fence canvas cannot read", () => {
  it("is invalid when a row has a value that is not a number", () => {
    expect(parseChartFence("type: bar\nJan -8\nFeb oops")).toBeUndefined();
  });

  it("is invalid when the type is unknown", () => {
    expect(parseChartFence("type: donut\na 1")).toBeUndefined();
  });

  it("is invalid when it holds no data", () => {
    expect(parseChartFence("type: bar\ntitle: Empty")).toBeUndefined();
    expect(parseChartFence("")).toBeUndefined();
  });

  it("is invalid when the source is over 12 000 characters", () => {
    const rows = Array.from({ length: 2000 }, (_, index) => `row${index} 1`).join("\n");
    expect(parseChartFence(`type: bar\n${rows}`)).toBeUndefined();
  });

  it("keeps at most 64 points", () => {
    const rows = Array.from({ length: 100 }, (_, index) => `row${index} 1`).join("\n");
    expect(parseChartFence(`type: bar\n${rows}`)?.labels).toHaveLength(64);
  });
});
