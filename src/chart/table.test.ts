import { describe, expect, it } from "vitest";
import { findTables, parseTableChart } from "./table.ts";

/** A two-column table with a header row and the given body rows. */
function table(...rows: readonly string[]): string {
  return ["| Month | Requests |", "| --- | --- |", ...rows].join("\n");
}

describe("a table chart", () => {
  it("qualifies a table whose first column holds labels and whose other column holds numbers", () => {
    expect(parseTableChart(table("| Jan | 12 |", "| Feb | 30 |"))).toEqual({
      kind: "bar",
      labels: ["Jan", "Feb"],
      series: [{ name: "Requests", values: [12, 30] }],
    });
  });

  it("does not qualify a table with one row, forty-one rows, no number or too few numbers", () => {
    expect(parseTableChart(table("| Jan | 12 |"))).toBeUndefined();
    const many = Array.from({ length: 41 }, (_, at) => `| Day ${at + 1} | ${at} |`);
    expect(parseTableChart(table(...many))).toBeUndefined();
    expect(parseTableChart(table("| Jan | small |", "| Feb | large |"))).toBeUndefined();
    // Three of five cells is 60%: below the 80% the rule asks for.
    expect(
      parseTableChart(
        table("| Jan | 1 |", "| Feb | 2 |", "| Mar | 3 |", "| Apr | n/a |", "| May | n/a |"),
      ),
    ).toBeUndefined();
  });

  it("qualifies the row counts at the edge of the rule", () => {
    const two = table("| Jan | 12 |", "| Feb | 30 |");
    const forty = table(...Array.from({ length: 40 }, (_, at) => `| Day ${at + 1} | ${at} |`));
    expect(parseTableChart(two)?.labels).toHaveLength(2);
    expect(parseTableChart(forty)?.labels).toHaveLength(40);
  });

  it("reads the units ms, %, $ and k as numbers", () => {
    const units = [
      "| Row | Time |",
      "| --- | --- |",
      "| a | 250ms |",
      "| b | 12% |",
      "| c | $5 |",
      "| d | 1.2k |",
    ].join("\n");
    expect(parseTableChart(units)?.series).toEqual([{ name: "Time", values: [250, 12, 5, 1200] }]);
  });

  it("draws a line when the labels are in order", () => {
    expect(parseTableChart(table("| 2021-01-01 | 1 |", "| 2021-02-01 | 2 |"))?.kind).toBe("line");
    expect(parseTableChart(table("| 2020 | 1 |", "| 2021 | 2 |"))?.kind).toBe("line");
    expect(parseTableChart(table("| 1 | 1 |", "| 2 | 4 |", "| 3 | 9 |"))?.kind).toBe("line");
  });

  it("draws grouped bars when the labels are not in order", () => {
    expect(parseTableChart(table("| Mon | 1 |", "| Wed | 2 |", "| Tue | 3 |"))?.kind).toBe("bar");
    // Dates out of order are not a line either.
    expect(parseTableChart(table("| 2021-02-01 | 1 |", "| 2021-01-01 | 2 |"))?.kind).toBe("bar");
  });

  it("leaves out the columns that hold no numbers", () => {
    const mixed = [
      "| Day | Note | Requests | Errors |",
      "| --- | --- | --- | --- |",
      "| Mon | calm | 12 | 1 |",
      "| Tue | busy | 30 | 4 |",
    ].join("\n");
    expect(parseTableChart(mixed)).toEqual({
      kind: "bar",
      labels: ["Mon", "Tue"],
      series: [
        { name: "Requests", values: [12, 30] },
        { name: "Errors", values: [1, 4] },
      ],
    });
  });

  it("qualifies a column that holds a number in exactly 80% of its cells", () => {
    const five = table("| Jan | 1 |", "| Feb | 2 |", "| Mar | 3 |", "| Apr | 4 |", "| May | n/a |");
    expect(parseTableChart(five)).toEqual({
      kind: "bar",
      labels: ["Jan", "Feb", "Mar", "Apr"],
      series: [{ name: "Requests", values: [1, 2, 3, 4] }],
    });
  });
});

describe("finding the tables in a reply", () => {
  it("finds each table and the lines it covers", () => {
    const text = [
      "Intro.",
      "",
      "| a | b |",
      "| --- | --- |",
      "| x | 1 |",
      "| y | 2 |",
      "",
      "After.",
      "",
      "a | b",
      "--- | ---",
      "1 | 2",
    ].join("\n");
    expect(findTables(text)).toEqual([
      {
        start: 2,
        end: 5,
        markdown: "| a | b |\n| --- | --- |\n| x | 1 |\n| y | 2 |",
      },
      { start: 9, end: 11, markdown: "a | b\n--- | ---\n1 | 2" },
    ]);
  });

  it("finds no table in prose, or in lines that only look like one", () => {
    expect(findTables("Intro.\n\nNo table here.")).toEqual([]);
    expect(findTables("| a | b |\n| x | 1 |")).toEqual([]);
    expect(findTables("| a | b |\n| --- |")).toEqual([]);
  });

  it("parses a table that has no outer pipes", () => {
    expect(parseTableChart("Day | Requests\n--- | ---\nMon | 12\nTue | 30")).toEqual({
      kind: "bar",
      labels: ["Mon", "Tue"],
      series: [{ name: "Requests", values: [12, 30] }],
    });
  });
});
