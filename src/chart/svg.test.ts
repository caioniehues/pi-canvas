import { describe, expect, it } from "vitest";
import { DARK_PALETTE } from "./palette.ts";
import type { ChartSpec } from "./spec.ts";
import { chartSvg } from "./svg.ts";

/** Every `x` of one kind of element, in document order. */
function attribute(svg: string, selector: string, name: string): number[] {
  return [...svg.matchAll(new RegExp(`<[a-z]+ ${selector}[^>]*\\s${name}="([-\\d.]+)"`, "gu"))].map(
    (match) => Number(match[1]),
  );
}

/** The `d` path of every slice, in document order. */
function slicePaths(svg: string): string[] {
  return [...svg.matchAll(/<path class="slice"[^>]*\sd="([^"]+)"/gu)].map(
    (match) => match[1] ?? "",
  );
}

const BAR: ChartSpec = {
  kind: "bar",
  title: "Monthly net change",
  labels: ["Jan", "Feb", "Mar"],
  series: [{ name: "", values: [-4, 6, 12] }],
};

describe("a bar chart", () => {
  it("draws one bar per row, in row order", () => {
    const svg = chartSvg(BAR, DARK_PALETTE);
    expect(attribute(svg, 'class="bar"', "x")).toHaveLength(3);
    const x = attribute(svg, 'class="bar"', "x");
    expect(x).toEqual(x.toSorted((left, right) => left - right));
  });

  it("grows a bar with its value, and hangs a negative bar under the zero line", () => {
    const svg = chartSvg(BAR, DARK_PALETTE);
    const heights = attribute(svg, 'class="bar"', "height");
    const ys = attribute(svg, 'class="bar"', "y");
    const top = (index: number) => ys[index] ?? 0;
    // The value -4 hangs below zero, so its top is lower than the value 6's top.
    expect(top(0)).toBeGreaterThan(top(1));
    expect(top(2)).toBeLessThan(top(1));
    // The value 12 is twice the value 6, so its bar is twice as tall.
    expect(heights[2]).toBeCloseTo((heights[1] ?? 0) * 2, 0);
  });

  it("draws the label of every row and the title", () => {
    const svg = chartSvg(BAR, DARK_PALETTE);
    for (const label of ["Jan", "Feb", "Mar", "Monthly net change"]) expect(svg).toContain(label);
  });

  it("draws the series color of the palette it is given", () => {
    expect(chartSvg(BAR, DARK_PALETTE)).toContain(`fill="${DARK_PALETTE.series[0]}"`);
  });

  it("draws no background, so the theme shows through", () => {
    const svg = chartSvg(BAR, DARK_PALETTE);
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).not.toMatch(/<rect[^>]*class="background"/u);
    expect(svg).not.toContain('fill="#ffffff"');
  });
});

const GROUPED: ChartSpec = {
  kind: "bar",
  labels: ["Mon", "Tue"],
  series: [
    { name: "Read", values: [12, 8] },
    { name: "Write", values: [3, 5] },
  ],
};

const LINES: ChartSpec = {
  kind: "line",
  labels: ["Q1", "Q2", "Q3"],
  series: [
    { name: "Read", values: [1, 4, 2] },
    { name: "Write", values: [2, 2, 5] },
  ],
};

const PIE: ChartSpec = {
  kind: "pie",
  labels: ["A", "B", "C", "D"],
  series: [{ name: "", values: [25, 25, 25, 25] }],
};

/** The center, the arc start and the arc end of a pie slice. */
function sliceArc(path: string): {
  center: [number, number];
  start: [number, number];
  end: [number, number];
} {
  const match =
    /^M ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+) A [\d.-]+ [\d.-]+ 0 [01] 1 ([\d.-]+) ([\d.-]+) Z$/u.exec(
      path,
    );
  if (match === null) throw new Error(`not a slice path: ${path}`);
  const value = (at: number) => Number(match[at]);
  return {
    center: [value(1), value(2)],
    start: [value(3), value(4)],
    end: [value(5), value(6)],
  };
}

/** The angle of a point around a center, in degrees clockwise from straight up. */
function angle(center: [number, number], point: [number, number]): number {
  const degrees = (Math.atan2(point[1] - center[1], point[0] - center[0]) * 180) / Math.PI;
  return (degrees + 450) % 360;
}

describe("a chart with one value per series", () => {
  it("draws grouped bars with one color per series", () => {
    const svg = chartSvg(GROUPED, DARK_PALETTE);
    const fills = [...svg.matchAll(/<rect class="bar"[^>]*\sfill="([^"]+)"/gu)].map(
      (match) => match[1],
    );
    expect(fills).toEqual([
      DARK_PALETTE.series[0],
      DARK_PALETTE.series[1],
      DARK_PALETTE.series[0],
      DARK_PALETTE.series[1],
    ]);
    const x = attribute(svg, 'class="bar"', "x");
    const width = attribute(svg, 'class="bar"', "width")[0] ?? 0;
    // The two bars of one label touch; the next label starts after a gap.
    expect((x[1] ?? 0) - (x[0] ?? 0)).toBeCloseTo(width, 2);
    expect((x[2] ?? 0) - (x[1] ?? 0)).toBeGreaterThan(width);
  });

  it("draws a legend with one dot and one name per series", () => {
    const svg = chartSvg(GROUPED, DARK_PALETTE);
    expect(svg.match(/class="legend-dot"/gu)).toHaveLength(2);
    expect(svg.match(/class="legend-label"/gu)).toHaveLength(2);
    expect(svg).toContain(">Read</text>");
    expect(svg).toContain(">Write</text>");
  });
});

describe("a line chart", () => {
  it("draws one path per series, in the series color, with no fill", () => {
    const svg = chartSvg(LINES, DARK_PALETTE);
    const paths = [...svg.matchAll(/<path class="line"[^>]*>/gu)].map((match) => match[0]);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toContain(`stroke="${DARK_PALETTE.series[0]}"`);
    expect(paths[1]).toContain(`stroke="${DARK_PALETTE.series[1]}"`);
    for (const path of paths) expect(path).toContain('fill="none"');
  });

  it("puts each point at its label and its value", () => {
    const svg = chartSvg(LINES, DARK_PALETTE);
    const [path = ""] = [...svg.matchAll(/<path class="line"[^>]*\sd="([^"]+)"/gu)].map(
      (match) => match[1] ?? "",
    );
    const points = [...path.matchAll(/(-?[\d.]+),(-?[\d.]+)/gu)].map((match) => [
      Number(match[1]),
      Number(match[2]),
    ]);
    expect(points).toHaveLength(3);
    const [first, second, third] = points as [number, number][];
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error(`not a path: ${path}`);
    }
    expect(first[0]).toBeLessThan(second[0]);
    expect(second[0]).toBeLessThan(third[0]);
    // The value 4 is higher than the value 1, so its y is smaller.
    expect(second[1]).toBeLessThan(first[1]);
  });
});

describe("a pie chart", () => {
  it("draws one slice per row, each in its own color", () => {
    const svg = chartSvg(PIE, DARK_PALETTE);
    const paths = slicePaths(svg);
    expect(paths).toHaveLength(4);
    expect(svg).toMatch(/<path class="slice"[^>]*fill="#[0-9a-f]{6}"/u);
    const fills = [...svg.matchAll(/<path class="slice"[^>]*\sfill="([^"]+)"/gu)].map(
      (match) => match[1],
    );
    expect(new Set(fills).size).toBe(4);
  });

  it("draws a slice over half the circle as the large arc", () => {
    const spec: ChartSpec = {
      kind: "pie",
      labels: ["Most", "Rest"],
      series: [{ name: "", values: [60, 40] }],
    };
    const [first = ""] = slicePaths(chartSvg(spec, DARK_PALETTE));
    // M cx cy L x y A r r 0 <large-arc> 1 x y Z
    expect(first.split(" ")[10]).toBe("1");
  });

  it("makes the slice angles add up to a full circle", () => {
    const arcs = slicePaths(chartSvg(PIE, DARK_PALETTE)).map(sliceArc);
    const sweeps = arcs.map((arc) => {
      const start = angle(arc.center, arc.start);
      const end = angle(arc.center, arc.end);
      return (end - start + 360) % 360;
    });
    const total = sweeps.reduce((sum, sweep) => sum + sweep, 0);
    expect(total).toBeCloseTo(360, 1);
    // Equal values give equal quarters, and the last slice ends where the first begins.
    for (const sweep of sweeps) expect(sweep).toBeCloseTo(90, 1);
    expect(arcs.at(-1)?.end).toEqual(arcs[0]?.start);
  });
});

describe("the other chart kinds", () => {
  it("draws a sparkline as one path, with no axis", () => {
    const spec: ChartSpec = {
      kind: "sparkline",
      labels: ["1", "2", "3", "4"],
      series: [{ name: "", values: [3, 1, 9, 4] }],
    };
    const svg = chartSvg(spec, DARK_PALETTE);
    expect(svg.match(/<path class="line"/gu)).toHaveLength(1);
    expect(svg).not.toContain('class="tick"');
  });

  it("draws one path per series of a sparkline, so no series goes missing", () => {
    const spec: ChartSpec = {
      kind: "sparkline",
      labels: ["1", "2", "3"],
      series: [
        { name: "Read", values: [3, 1, 9] },
        { name: "Write", values: [2, 4, 6] },
      ],
    };
    expect(chartSvg(spec, DARK_PALETTE).match(/<path class="line"/gu)).toHaveLength(2);
  });

  it("draws a scatter as one dot per point", () => {
    const spec: ChartSpec = {
      kind: "scatter",
      labels: ["a", "b", "c"],
      series: [{ name: "", values: [2, 5, 4] }],
    };
    const svg = chartSvg(spec, DARK_PALETTE);
    expect(svg.match(/class="dot"/gu)).toHaveLength(3);
  });

  it("draws one cell per heatmap value, with the row labels", () => {
    const spec: ChartSpec = {
      kind: "heatmap",
      labels: ["Mon", "Tue"],
      series: [],
      heatmap: [
        [1, 2, 3],
        [4, 5, 6],
      ],
    };
    const svg = chartSvg(spec, DARK_PALETTE);
    expect(svg.match(/class="cell"/gu)).toHaveLength(6);
    expect(svg).toContain(">Mon</text>");
    expect(svg).toContain(">Tue</text>");
  });
});
