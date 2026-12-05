/**
 * The Text fallback of a Chart fence: the chart as Unicode text, for a terminal that draws no pictures.
 *
 * The drawing is adapted from `@howaboua/pi-unicode-charts` 0.1.6 (`src/chart.ts`, MIT, Copyright (c) 2026 Howaboua).
 * The original is unchanged where possible: the same plot rows, glyphs, number format and label placement, so an old
 * session draws the same shape. A pie has no Unicode drawing of its own, so it falls back to bars, and a chart of
 * several series draws one small chart per series, under the series name.
 */
import type { ChartSpec } from "./spec.ts";

const MINIMUM_WIDTH = 24;
const MAXIMUM_WIDTH = 80;
const PLOT_ROWS = 8;
const SPARK_GLYPHS = "▁▂▃▄▅▆▇█";
const HEAT_GLYPHS = "░▒▓█";
const BRAILLE_DOTS = [
  [0, 0, 1],
  [0, 1, 2],
  [0, 2, 4],
  [1, 0, 8],
  [1, 1, 16],
  [1, 2, 32],
  [0, 3, 64],
  [1, 3, 128],
] as const;

interface Point {
  readonly label: string;
  readonly value: number;
}

interface HeatRow {
  readonly label: string;
  readonly values: readonly number[];
}

/** The points of one series, in label order. */
function pointsOf(spec: ChartSpec, seriesIndex: number): Point[] {
  const values = spec.series[seriesIndex]?.values ?? [];
  return spec.labels.map((label, row) => ({ label, value: values[row] ?? 0 }));
}

function heatRows(spec: ChartSpec): HeatRow[] {
  return spec.labels.map((label, row) => ({ label, values: spec.heatmap?.[row] ?? [] }));
}

/** Value ticks: `1.2k` above a thousand, one decimal below it. */
function formatNumber(value: number): string {
  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toFixed(Math.abs(value) >= 10000 ? 0 : 1).replace(/\.0$/u, "")}k`;
  }
  if (Number.isInteger(value)) return String(value);
  const absolute = Math.abs(value);
  if (absolute >= 1) return value.toFixed(1).replace(/\.0$/u, "");
  if (absolute >= 0.01) return value.toFixed(2).replace(/0+$/u, "").replace(/\.$/u, "");
  return value.toExponential(1).replace(/\.0e/u, "e");
}

function displayWidth(value: string): number {
  return Array.from(value).reduce((width, character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    if (
      (codePoint >= 0x300 && codePoint <= 0x36f) ||
      (codePoint >= 0xfe00 && codePoint <= 0xfe0f)
    ) {
      return width;
    }
    if (
      codePoint >= 0x1100 &&
      (codePoint <= 0x115f ||
        codePoint === 0x2329 ||
        codePoint === 0x232a ||
        (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
        (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
        (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
        (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
        (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
        (codePoint >= 0xff00 && codePoint <= 0xff60) ||
        (codePoint >= 0xffe0 && codePoint <= 0xffe6))
    ) {
      return width + 2;
    }
    return width + 1;
  }, 0);
}

function truncate(value: string, width: number): string {
  if (displayWidth(value) <= width) return value;
  if (width <= 1) return "…";
  let output = "";
  for (const character of value) {
    if (displayWidth(`${output}${character}…`) > width) break;
    output += character;
  }
  return `${output}…`;
}

function padEndWidth(value: string, width: number): string {
  return `${value}${" ".repeat(Math.max(0, width - displayWidth(value)))}`;
}

function center(value: string, width: number): string {
  const remaining = Math.max(0, width - displayWidth(value));
  return `${" ".repeat(Math.floor(remaining / 2))}${value}${" ".repeat(Math.ceil(remaining / 2))}`;
}

function barAxisValue(row: number, minimum: number, maximum: number, zeroRow: number): number {
  if (row === zeroRow) return 0;
  if (row === 0) return maximum;
  if (row === PLOT_ROWS - 1) return minimum;
  return (maximum + minimum) / 2;
}

function barCell(
  value: number,
  row: number,
  width: number,
  minimum: number,
  maximum: number,
): string {
  if (value === 0) return " ".repeat(width);
  const range = maximum - minimum;
  const zeroPosition = (PLOT_ROWS * maximum) / range;
  const valuePosition = (PLOT_ROWS * (maximum - value)) / range;
  const start = Math.min(zeroPosition, valuePosition);
  const end = Math.max(zeroPosition, valuePosition);
  const overlapStart = Math.max(start, row);
  const overlapEnd = Math.min(end, row + 1);
  const fraction = overlapEnd - overlapStart;
  if (fraction <= 0) return " ".repeat(width);

  const touchesTop = overlapStart <= row;
  const touchesBottom = overlapEnd >= row + 1;
  const glyph =
    fraction >= 0.875
      ? "█"
      : touchesTop
        ? fraction < 0.375
          ? "▔"
          : "▀"
        : touchesBottom
          ? (SPARK_GLYPHS[Math.max(0, Math.ceil(fraction * 8) - 1)] ?? "▁")
          : (overlapStart + overlapEnd) / 2 < row + 0.5
            ? "▀"
            : "▄";
  return glyph.repeat(width);
}

function renderBars(points: readonly Point[], width: number): string[] {
  const values = points.map((point) => point.value);
  const minimum = Math.min(0, ...values);
  let maximum = Math.max(0, ...values);
  const zeroOnly = minimum === maximum;
  if (zeroOnly) maximum = 1;
  const range = maximum - minimum;
  const zeroRow = Math.min(PLOT_ROWS - 1, Math.floor((PLOT_ROWS * maximum) / range));
  const tickRows = new Set(zeroOnly ? [zeroRow] : [0, PLOT_ROWS - 1, zeroRow]);
  if (!zeroOnly && (zeroRow === 0 || zeroRow === PLOT_ROWS - 1)) {
    tickRows.add(Math.floor(PLOT_ROWS / 2));
  }
  const tickLabels = Array.from({ length: PLOT_ROWS }, (_, row) =>
    tickRows.has(row) ? formatNumber(barAxisValue(row, minimum, maximum, zeroRow)) : "",
  );
  const yLabelWidth = Math.max(3, ...tickLabels.map((label) => displayWidth(label)));
  const plotWidth = width - yLabelWidth - 3;
  if (plotWidth < points.length) return [];

  const gap = points.length * 2 - 1 <= plotWidth ? 1 : 0;
  const barWidth = Math.max(1, Math.floor((plotWidth - gap * (points.length - 1)) / points.length));
  const usedWidth = points.length * barWidth + gap * (points.length - 1);
  const lines: string[] = [];

  for (let row = 0; row < PLOT_ROWS; row += 1) {
    const label = tickLabels[row] ?? "";
    const bars = values.map((value) => barCell(value, row, barWidth, minimum, maximum));
    lines.push(
      `${label.padStart(yLabelWidth)} ${row === zeroRow ? "┼" : "┤"}${bars.join(" ".slice(0, gap))}`,
    );
  }

  lines.push(`${"".padStart(yLabelWidth)} └${"─".repeat(usedWidth)}`);
  const labels = points
    .map((point) => center(truncate(point.label, barWidth), barWidth).padEnd(barWidth + gap))
    .join("");
  lines.push(`${"".padStart(yLabelWidth + 2)}${labels.trimEnd()}`);
  return lines;
}

function resample(values: readonly number[], limit: number): number[] {
  if (limit <= 1) return values.length > 0 ? [values[0] ?? 0] : [];
  if (values.length === 0) return [];
  if (values.length === 1) return Array.from({ length: limit }, () => values[0] ?? 0);
  return Array.from({ length: limit }, (_, index) => {
    const sourcePosition = (index * (values.length - 1)) / (limit - 1);
    const lowerIndex = Math.floor(sourcePosition);
    const upperIndex = Math.ceil(sourcePosition);
    const lower = values[lowerIndex] ?? values[values.length - 1] ?? 0;
    const upper = values[upperIndex] ?? lower;
    return lower + (upper - lower) * (sourcePosition - lowerIndex);
  });
}

function renderSparkline(points: readonly Point[], width: number): string[] {
  const values = points.map((point) => point.value);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const minimumLabel = formatNumber(minimum);
  const maximumLabel = formatNumber(maximum);
  const chartWidth = Math.max(
    4,
    width - displayWidth(minimumLabel) - displayWidth(maximumLabel) - 2,
  );
  const sampled = resample(values, chartWidth);
  const range = maximum - minimum || 1;
  const spark = sampled
    .map((value) => SPARK_GLYPHS[Math.min(7, Math.floor(((value - minimum) / range) * 8))] ?? "▁")
    .join("");
  return [`${minimumLabel} ${spark} ${maximumLabel}`];
}

function drawLine(x0: number, y0: number, x1: number, y1: number, dots: Set<string>): void {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;

  while (true) {
    dots.add(`${x},${y}`);
    if (x === x1 && y === y1) return;
    const twice = 2 * error;
    if (twice >= dy) {
      error += dy;
      x += sx;
    }
    if (twice <= dx) {
      error += dx;
      y += sy;
    }
  }
}

function drawPoint(x: number, y: number, width: number, height: number, dots: Set<string>): void {
  const startX = x >= width - 1 ? x - 1 : x;
  const startY = y >= height - 1 ? y - 1 : y;
  for (let offsetY = 0; offsetY < 2; offsetY += 1) {
    for (let offsetX = 0; offsetX < 2; offsetX += 1) {
      const dotX = startX + offsetX;
      const dotY = startY + offsetY;
      if (dotX < width && dotY < height) dots.add(`${dotX},${dotY}`);
    }
  }
}

function renderBraille(points: readonly Point[], connect: boolean, width: number): string[] {
  const yValues = points.map((point) => point.value);
  const minimum = Math.min(...yValues);
  const maximum = Math.max(...yValues);
  const range = maximum - minimum || 1;
  const middleRow = Math.floor(PLOT_ROWS / 2);
  const tickLabels = [
    formatNumber(maximum),
    formatNumber(maximum - ((maximum - minimum) * middleRow) / (PLOT_ROWS - 1)),
    formatNumber(minimum),
  ];
  const yLabelWidth = Math.max(3, ...tickLabels.map((label) => displayWidth(label)));
  const plotColumns = width - yLabelWidth - 3;
  if (plotColumns < 4) return [];

  const dotWidth = plotColumns * 2;
  const dotHeight = PLOT_ROWS * 4;
  const dots = new Set<string>();
  const coordinates = points.map((point, index) => ({
    x: points.length === 1 ? 0 : Math.round((index * (dotWidth - 1)) / (points.length - 1)),
    y: dotHeight - 1 - Math.round(((point.value - minimum) / range) * (dotHeight - 1)),
  }));

  for (let index = 0; index < coordinates.length; index += 1) {
    const point = coordinates[index];
    if (point === undefined) continue;
    if (connect && index > 0) {
      const previous = coordinates[index - 1];
      if (previous !== undefined) drawLine(previous.x, previous.y, point.x, point.y, dots);
    } else {
      drawPoint(point.x, point.y, dotWidth, dotHeight, dots);
    }
  }

  const lines: string[] = [];
  for (let row = 0; row < PLOT_ROWS; row += 1) {
    const label =
      row === 0
        ? (tickLabels[0] ?? "")
        : row === middleRow
          ? (tickLabels[1] ?? "")
          : row === PLOT_ROWS - 1
            ? (tickLabels[2] ?? "")
            : "";
    let chart = "";
    for (let column = 0; column < plotColumns; column += 1) {
      let bits = 0;
      for (const [dotX, dotY, bit] of BRAILLE_DOTS) {
        if (dots.has(`${column * 2 + dotX},${row * 4 + dotY}`)) bits |= bit;
      }
      chart += String.fromCodePoint(0x2800 + bits);
    }
    lines.push(`${label.padStart(yLabelWidth)} ┤${chart}`);
  }

  lines.push(`${"".padStart(yLabelWidth)} └${"─".repeat(plotColumns)}`);
  const first = truncate(points[0]?.label ?? "", Math.floor(plotColumns / 2));
  const last = truncate(points[points.length - 1]?.label ?? "", Math.floor(plotColumns / 2));
  const spacer = Math.max(1, plotColumns - displayWidth(first) - displayWidth(last));
  lines.push(`${"".padStart(yLabelWidth + 2)}${first}${" ".repeat(spacer)}${last}`);
  return lines;
}

function renderHeatmap(rows: readonly HeatRow[], width: number): string[] {
  const rowLabelWidth = Math.min(14, Math.max(3, ...rows.map((row) => displayWidth(row.label))));
  const columns = Math.max(0, ...rows.map((row) => row.values.length));
  const plotWidth = width - rowLabelWidth - 3;
  if (columns === 0 || plotWidth < 1) return [];

  const allValues = rows.flatMap((row) => row.values);
  if (allValues.length === 0) return [];
  const minimum = Math.min(...allValues);
  const maximum = Math.max(...allValues);
  const range = maximum - minimum || 1;
  const visibleColumns = Math.min(columns, plotWidth);
  const columnWidths = Array.from(
    { length: visibleColumns },
    (_, index) =>
      Math.floor(plotWidth / visibleColumns) + (index < plotWidth % visibleColumns ? 1 : 0),
  );
  const lines = rows.map((row) => {
    const values = resample(row.values, visibleColumns);
    const cells = values
      .map((value, index) => {
        const glyph = HEAT_GLYPHS[Math.min(3, Math.floor(((value - minimum) / range) * 4))] ?? "░";
        return glyph.repeat(columnWidths[index] ?? 1);
      })
      .join("");
    return `${padEndWidth(truncate(row.label, rowLabelWidth), rowLabelWidth)} │ ${cells}`;
  });
  lines.push(`${"".padStart(rowLabelWidth + 3)}${HEAT_GLYPHS}  low → high`);
  return lines;
}

/** The chart as Unicode lines, at most 80 columns wide. */
export function chartText(spec: ChartSpec, availableWidth: number): readonly string[] {
  if (!Number.isFinite(availableWidth) || availableWidth < MINIMUM_WIDTH) return [];
  const width = Math.min(MAXIMUM_WIDTH, Math.floor(availableWidth));
  const draw = (points: readonly Point[]): string[] =>
    spec.kind === "sparkline"
      ? renderSparkline(points, width)
      : spec.kind === "bar" || spec.kind === "pie"
        ? renderBars(points, width)
        : renderBraille(points, spec.kind === "line", width);

  const body =
    spec.kind === "heatmap"
      ? renderHeatmap(heatRows(spec), width)
      : spec.series.length > 1
        ? spec.series.flatMap((series, at) => [`${series.name}`, ...draw(pointsOf(spec, at)), ""])
        : draw(pointsOf(spec, 0));
  if (body.length === 0) return [];
  const lines = spec.title === undefined ? body : [spec.title, ...body];
  return lines.map((line) => truncate(line, width));
}
