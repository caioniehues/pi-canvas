/**
 * A chart spec and a palette to an SVG string. The drawing follows oh-my-pi's table chart (MIT): a 720-unit canvas,
 * rounded bars, hairline gridlines over the border color, one line per series and a legend beside the plot.
 *
 * The output holds no filled background, so a Chart fence follows the active pi theme. Nothing here reads a file or a
 * URL, and nothing is drawn outside the canvas.
 */
import type { ChartPalette } from "./palette.ts";
import type { ChartSpec } from "./spec.ts";

const WIDTH = 720;
const PAD = 12;
const TITLE_SIZE = 15;
const TICK_SIZE = 11;
const PLOT_HEIGHT = 220;
const RADIUS = 3;
/** The room the value ticks take on the left of the plot. */
const AXIS_WIDTH = 44;
/** The room a row label takes under the plot. */
const LABEL_HEIGHT = 22;
/** The radius of a pie, and the height of a sparkline plot. */
const PIE_RADIUS = 96;
const SPARK_HEIGHT = 80;
/** The height of one heatmap row. */
const HEAT_ROW_HEIGHT = 26;

/** The font stack, best first, shared with the rasterizer's font files. */
const FONT = "'DejaVu Sans', 'Helvetica Neue', Arial, sans-serif";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** A coordinate or size in SVG units, with at most two decimals and no `-0`. */
function num(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
}

/** A short tick label: `1.2k` above a thousand, one decimal below it. */
function tickLabel(value: number): string {
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/u, "")}k`;
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(1).replace(/\.0$/u, "");
}

interface TextStyle {
  readonly size?: number;
  readonly fill: string;
  readonly anchor?: "start" | "middle" | "end";
  readonly className?: string;
}

function text(x: number, y: number, content: string, style: TextStyle): string {
  const anchor = style.anchor === undefined ? "" : ` text-anchor="${style.anchor}"`;
  const className = style.className === undefined ? "" : ` class="${style.className}"`;
  return `<text${className} x="${num(x)}" y="${num(y)}" font-size="${num(style.size ?? TICK_SIZE)}" fill="${style.fill}"${anchor}>${escapeXml(content)}</text>`;
}

/** The title line, when the spec has one. */
function titleLine(spec: ChartSpec, palette: ChartPalette): string {
  if (spec.title === undefined) return "";
  return text(PAD, PAD + TITLE_SIZE - 3, spec.title, {
    size: TITLE_SIZE,
    fill: palette.fg,
    className: "title",
  });
}

/** One color per series, reusing the first colors when a chart has more series than the palette holds. */
function seriesColor(palette: ChartPalette, index: number): string {
  return palette.series[index % palette.series.length] ?? palette.fg;
}

/** The top of the plot, below the title. */
function plotTop(spec: ChartSpec): number {
  return PAD + (spec.title === undefined ? 0 : TITLE_SIZE + 8) + 6;
}

interface Plot {
  readonly top: number;
  readonly bottom: number;
  readonly minimum: number;
  readonly maximum: number;
  /** The value of each gridline, in draw order from the top. */
  readonly ticks: readonly number[];
}

/** A range whose ticks land on round steps of 1, 2, 2.5 or 5 times a power of ten. */
function roundRange(
  lowest: number,
  highest: number,
): { minimum: number; maximum: number; ticks: readonly number[] } {
  let low = lowest;
  let high = highest;
  if (high - low < 1e-9) {
    const pad = Math.abs(high) / 2 || 0.5;
    low -= pad;
    high += pad;
  }
  const rough = (high - low) / 3;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const residual = rough / magnitude;
  const step =
    magnitude *
    (residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10);
  const minimum = Math.floor(low / step) * step;
  const maximum = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let value = minimum; value <= maximum + step / 1000; value += step) {
    ticks.push(Math.round(value * 1000) / 1000);
  }
  return { minimum, maximum, ticks };
}

/** The value range a chart draws, with zero included for bar charts. */
function plotOf(spec: ChartSpec, includeZero: boolean, top = plotTop(spec)): Plot {
  const values = spec.series.flatMap((series) => series.values);
  const lowest = values.length === 0 ? 0 : Math.min(...values);
  const highest = values.length === 0 ? 0 : Math.max(...values);
  return {
    top,
    bottom: top + (spec.kind === "sparkline" ? SPARK_HEIGHT : PLOT_HEIGHT),
    ...roundRange(
      includeZero ? Math.min(0, lowest) : lowest,
      includeZero ? Math.max(0, highest) : highest,
    ),
  };
}

function yOf(value: number, plot: Plot): number {
  const span = plot.maximum - plot.minimum || 1;
  return plot.bottom - ((value - plot.minimum) / span) * (plot.bottom - plot.top);
}

/** The x of the point at `row`, spread across the plot. */
function xOf(row: number, count: number, plotLeft: number, plotWidth: number): number {
  if (count <= 1) return plotLeft + plotWidth / 2;
  return plotLeft + (plotWidth * row) / (count - 1);
}

/** The gridlines and their tick labels, on round steps of the value range. */
function gridlines(plot: Plot, palette: ChartPalette, plotLeft: number, plotRight: number): string {
  const parts: string[] = [];
  for (const value of plot.ticks) {
    const y = yOf(value, plot);
    parts.push(
      `<line class="grid" x1="${num(plotLeft)}" y1="${num(y)}" x2="${num(plotRight)}" y2="${num(y)}" stroke="${palette.border}" stroke-opacity="0.5" />`,
    );
    parts.push(
      text(plotLeft - 6, y + 4, tickLabel(value), {
        fill: palette.muted,
        anchor: "end",
        className: "tick",
      }),
    );
  }
  return parts.join("");
}

/** The bars of a chart: one bar per row, or one bar per series in a group. */
function bars(spec: ChartSpec, plot: Plot, palette: ChartPalette): string {
  const plotLeft = PAD + AXIS_WIDTH;
  const plotWidth = WIDTH - PAD - plotLeft;
  const count = spec.labels.length;
  const groupWidth = plotWidth / Math.max(1, count);
  const seriesCount = Math.max(1, spec.series.length);
  const barWidth = Math.max(1, Math.min(48, (groupWidth * 0.7) / seriesCount));
  const zeroY = yOf(0, plot);
  const shapes: string[] = [];
  spec.labels.forEach((_, row) => {
    const groupCenter = plotLeft + groupWidth * (row + 0.5);
    spec.series.forEach((series, at) => {
      const valueY = yOf(series.values[row] ?? 0, plot);
      const x = groupCenter - (barWidth * seriesCount) / 2 + at * barWidth;
      shapes.push(
        `<rect class="bar" x="${num(x)}" y="${num(Math.min(valueY, zeroY))}" width="${num(barWidth)}" height="${num(Math.abs(valueY - zeroY))}" rx="${RADIUS}" fill="${seriesColor(palette, at)}" />`,
      );
    });
  });
  return shapes.join("");
}

/** The label under each row. */
function rowLabels(
  spec: ChartSpec,
  plot: Plot,
  palette: ChartPalette,
  positions: (row: number) => number,
): string {
  return spec.labels
    .map((label, row) =>
      text(positions(row), plot.bottom + LABEL_HEIGHT - 4, label, {
        fill: palette.muted,
        anchor: "middle",
        className: "label",
      }),
    )
    .join("");
}

/** The key for a chart with more than one series: a dot and the series name, in series order. */
function legend(
  spec: ChartSpec,
  palette: ChartPalette,
  top: number,
): { body: string; height: number } {
  if (spec.series.length < 2) return { body: "", height: 0 };
  let x = PAD;
  const items = spec.series.map((series, at) => {
    const item =
      `<g class="legend"><circle class="legend-dot" cx="${num(x + 4)}" cy="${num(top + 4)}" r="4" fill="${seriesColor(palette, at)}" />` +
      text(x + 14, top + 8, series.name, { fill: palette.muted, className: "legend-label" }) +
      "</g>";
    x += 14 + series.name.length * 7 + 16;
    return item;
  });
  return { body: items.join(""), height: 22 };
}

/** One path per series, and a dot at each point for a scatter. */
function lines(spec: ChartSpec, plot: Plot, palette: ChartPalette): string {
  const plotLeft = PAD + AXIS_WIDTH;
  const plotWidth = WIDTH - PAD - plotLeft;
  const count = spec.labels.length;
  return spec.series
    .map((series, at) => {
      const points = series.values.map((value, row) => ({
        x: xOf(row, count, plotLeft, plotWidth),
        y: yOf(value, plot),
      }));
      const color = seriesColor(palette, at);
      if (spec.kind === "scatter") {
        return points
          .map(
            (point) =>
              `<circle class="dot" cx="${num(point.x)}" cy="${num(point.y)}" r="3" fill="${color}" />`,
          )
          .join("");
      }
      const path = points
        .map((point, index) => `${index === 0 ? "M" : "L"}${num(point.x)},${num(point.y)}`)
        .join(" ");
      return `<path class="line" d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`;
    })
    .join("");
}

/** The plot area of a bar, line or scatter chart, with its labels and legend. */
function drawPlot(spec: ChartSpec, palette: ChartPalette): { body: string; height: number } {
  const plot = plotOf(spec, spec.kind === "bar");
  const plotLeft = PAD + AXIS_WIDTH;
  const plotRight = WIDTH - PAD;
  const plotWidth = plotRight - plotLeft;
  const groupWidth = plotWidth / Math.max(1, spec.labels.length);
  const positions =
    spec.kind === "bar"
      ? (row: number) => plotLeft + groupWidth * (row + 0.5)
      : (row: number) => xOf(row, spec.labels.length, plotLeft, plotWidth);
  const key = legend(spec, palette, plot.bottom + LABEL_HEIGHT + 6);
  return {
    body: [
      titleLine(spec, palette),
      gridlines(plot, palette, plotLeft, plotRight),
      spec.kind === "bar" ? bars(spec, plot, palette) : lines(spec, plot, palette),
      rowLabels(spec, plot, palette, positions),
      key.body,
    ].join(""),
    height: Math.ceil(plot.bottom + LABEL_HEIGHT + 6 + key.height + PAD),
  };
}

/** One flat line per series, with no axis, for a sparkline. */
function drawSparkline(spec: ChartSpec, palette: ChartPalette): { body: string; height: number } {
  const top = plotTop(spec) + 10;
  const plot = plotOf(spec, false, top);
  const count = spec.labels.length;
  const paths = spec.series.map((series, at) => {
    const points = series.values.map((value, row) => ({
      x: xOf(row, count, PAD, WIDTH - 2 * PAD),
      y: yOf(value, plot),
    }));
    const path = points
      .map((point, index) => `${index === 0 ? "M" : "L"}${num(point.x)},${num(point.y)}`)
      .join(" ");
    return `<path class="line" d="${path}" fill="none" stroke="${seriesColor(palette, at)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`;
  });
  return {
    body: [titleLine(spec, palette), ...paths].join(""),
    height: Math.ceil(plot.bottom + PAD),
  };
}

/** One slice per row, in series colors, with the labels beside the pie. */
function drawPie(spec: ChartSpec, palette: ChartPalette): { body: string; height: number } {
  const values = spec.series[0]?.values ?? [];
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  const centerX = WIDTH / 2;
  const centerY = plotTop(spec) + PIE_RADIUS + 4;
  const pointAt = (fraction: number): [number, number] => {
    const radians = (fraction * 360 - 90) * (Math.PI / 180);
    return [centerX + PIE_RADIUS * Math.cos(radians), centerY + PIE_RADIUS * Math.sin(radians)];
  };
  const shapes: string[] = [];
  let done = 0;
  values.forEach((value, row) => {
    const start = pointAt(total > 0 ? done / total : 0);
    done += Math.max(0, value);
    const isLast = row === values.length - 1;
    const end = isLast ? pointAt(0) : pointAt(total > 0 ? done / total : 0);
    const sweep = total > 0 ? (Math.max(0, value) / total) * 360 : 0;
    // An arc flag of 0 draws the shorter arc, so a slice over half the circle needs 1.
    const largeArc = sweep > 180 ? 1 : 0;
    const color = seriesColor(palette, row);
    shapes.push(
      `<path class="slice" d="M ${num(centerX)} ${num(centerY)} L ${num(start[0])} ${num(start[1])} A ${PIE_RADIUS} ${PIE_RADIUS} 0 ${largeArc} 1 ${num(end[0])} ${num(end[1])} Z" fill="${color}" />`,
    );
  });
  const keyTop = centerY + PIE_RADIUS + 16;
  let x = PAD;
  const key = spec.labels.map((label, row) => {
    const color = seriesColor(palette, row);
    const item =
      `<g class="slice-legend"><circle class="legend-dot" cx="${num(x + 4)}" cy="${num(keyTop + 4)}" r="4" fill="${color}" />` +
      text(x + 14, keyTop + 8, label, { fill: palette.muted, className: "legend-label" }) +
      "</g>";
    x += 14 + label.length * 7 + 16;
    return item;
  });
  return {
    body: [titleLine(spec, palette), shapes.join(""), key.join("")].join(""),
    height: Math.ceil(keyTop + 8 + PAD),
  };
}

/** One cell per value, in series color, its opacity showing the value. */
function drawHeatmap(spec: ChartSpec, palette: ChartPalette): { body: string; height: number } {
  const top = plotTop(spec) + 4;
  const labelWidth = AXIS_WIDTH + 44;
  const plotLeft = PAD + labelWidth;
  const plotWidth = WIDTH - PAD - plotLeft;
  const rows = spec.heatmap ?? [];
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const cells = rows.flatMap((row) => row);
  const lowest = cells.length === 0 ? 0 : Math.min(...cells);
  const highest = cells.length === 0 ? 0 : Math.max(...cells);
  const span = highest - lowest || 1;
  const cellWidth = plotWidth / columns;
  const shapes: string[] = [];
  rows.forEach((row, rowIndex) => {
    shapes.push(
      text(
        plotLeft - 8,
        top + rowIndex * HEAT_ROW_HEIGHT + HEAT_ROW_HEIGHT * 0.7,
        spec.labels[rowIndex] ?? "",
        {
          fill: palette.muted,
          anchor: "end",
          className: "label",
        },
      ),
    );
    row.forEach((value, column) => {
      const opacity = 0.15 + ((value - lowest) / span) * 0.85;
      shapes.push(
        `<rect class="cell" x="${num(plotLeft + column * cellWidth + 1)}" y="${num(top + rowIndex * HEAT_ROW_HEIGHT + 1)}" width="${num(Math.max(1, cellWidth - 2))}" height="${HEAT_ROW_HEIGHT - 2}" rx="${RADIUS}" fill="${seriesColor(palette, 0)}" fill-opacity="${num(opacity)}" />`,
      );
    });
  });
  return {
    body: [titleLine(spec, palette), shapes.join("")].join(""),
    height: Math.ceil(top + rows.length * HEAT_ROW_HEIGHT + PAD),
  };
}

function draw(spec: ChartSpec, palette: ChartPalette): { body: string; height: number } {
  switch (spec.kind) {
    case "sparkline":
      return drawSparkline(spec, palette);
    case "pie":
      return drawPie(spec, palette);
    case "heatmap":
      return drawHeatmap(spec, palette);
    default:
      return drawPlot(spec, palette);
  }
}

/** One line that names the chart, for a screen reader. */
function alt(spec: ChartSpec): string {
  const names = spec.series
    .map((series) => series.name)
    .filter((name) => name !== "")
    .join(", ");
  const lead = spec.title === undefined ? "" : `${spec.title}. `;
  return `${lead}${spec.kind} chart${names === "" ? "" : ` of ${names}`}`;
}

export function chartSvg(spec: ChartSpec, palette: ChartPalette): string {
  const drawn = draw(spec, palette);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${drawn.height}" viewBox="0 0 ${WIDTH} ${drawn.height}" font-family="${FONT}" font-size="13" role="img" aria-label="${escapeXml(alt(spec))}">`,
    drawn.body,
    "</svg>",
  ].join("");
}
