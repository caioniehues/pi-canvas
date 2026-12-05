/**
 * Parses a Chart fence into a chart spec: pi-unicode-charts' format, plus a `series:` line and `type: pie`.
 *
 * Every data row must read cleanly. A bad row, an unknown type or no data makes the fence invalid, so the reply keeps
 * it as code instead of hiding content behind a guess. Input over 12 000 characters is invalid, and at most 64 points
 * and 32 heatmap rows are drawn.
 */
import type { ChartKind, ChartSeries, ChartSpec } from "./spec.ts";

const CHART_KINDS: readonly ChartKind[] = ["bar", "line", "scatter", "sparkline", "heatmap", "pie"];
const MAX_SOURCE_LENGTH = 12_000;
const MAX_POINTS = 64;
const MAX_HEATMAP_ROWS = 32;

const TYPE_LINE = /^type\s*:\s*([a-z]+)\s*$/iu;
const BARE_TYPE_LINE = /^(?:bar|histogram|line|scatter|sparkline|heatmap|pie)$/iu;
const TITLE_LINE = /^title\s*:\s*(.*?)\s*$/iu;
const SERIES_LINE = /^series\s*:\s*(.*?)\s*$/iu;
const DATA_LINE = /^data\s*:\s*$/iu;
const SETTING_LINE = /^(?:width|height|x[-_ ]?min|x[-_ ]?max|y[-_ ]?min|y[-_ ]?max)\s*:/iu;
const SEPARATOR_ROW = /^[-|]+$/u;
const DELIMITER = /\s*[|,\t]\s*/u;
const WHITESPACE = /\s+/u;
const LABEL_AND_PERCENT_VALUE = /^(.*?)\s+(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%?)$/iu;

interface Header {
  readonly kind: ChartKind;
  readonly title: string | undefined;
  readonly seriesNames: readonly string[];
  readonly dataLines: readonly string[];
}

interface Points {
  readonly labels: readonly string[];
  readonly values: readonly number[];
}

/** The kind a `type:` value names, or undefined when the fence names no kind canvas knows. */
function chartKind(value: string): ChartKind | undefined {
  const name = value.trim().toLowerCase();
  return name === "histogram" ? "bar" : CHART_KINDS.find((kind) => kind === name);
}

/** A number without its `%`, as pi-unicode-charts reads one. */
function parseNumber(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const number = Number(value.trim().replace(/%$/u, ""));
  return Number.isFinite(number) ? number : undefined;
}

/** The fields of one row: pipes, commas and tabs first, then whitespace when the row has no such separator. */
function fields(line: string): readonly string[] {
  const delimited = line.split(DELIMITER).filter(Boolean);
  return delimited.length >= 2 ? delimited : line.split(WHITESPACE).filter(Boolean);
}

/** A row canvas skips: one that is blank or a run of separators. */
function skipped(line: string): boolean {
  const trimmed = line.trim();
  return trimmed === "" || SEPARATOR_ROW.test(trimmed);
}

/** Reads the header lines, and hands back the data rows as they were written. */
function readHeader(lines: readonly string[]): Header | undefined {
  let kind: ChartKind | undefined;
  let title: string | undefined;
  let seriesNames: readonly string[] = [];
  const dataLines: string[] = [];
  for (const sourceLine of lines) {
    const line = sourceLine.trim();
    if (line === "" || line.startsWith("#")) continue;

    const typeMatch = TYPE_LINE.exec(line);
    if (typeMatch) {
      const parsed = chartKind(typeMatch[1] ?? "");
      if (parsed === undefined) return undefined;
      kind = parsed;
      continue;
    }
    if (kind === undefined && BARE_TYPE_LINE.test(line)) {
      kind = chartKind(line);
      continue;
    }
    const titleMatch = TITLE_LINE.exec(line);
    if (titleMatch) {
      title = titleMatch[1]?.trim() === "" ? undefined : titleMatch[1]?.trim();
      continue;
    }
    const seriesMatch = SERIES_LINE.exec(line);
    if (seriesMatch) {
      const names = (seriesMatch[1] ?? "")
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
      if (names.length === 0) return undefined;
      seriesNames = names;
      continue;
    }
    if (DATA_LINE.test(line)) continue;
    if (SETTING_LINE.test(line)) continue;
    dataLines.push(sourceLine);
  }
  return { kind: kind ?? "bar", title, seriesNames, dataLines };
}

/** A `Label value` row, as pi-unicode-charts reads one. */
function readPoint(line: string, index: number): Points | undefined {
  const trimmed = line.trim();
  const cells = fields(trimmed);
  if (cells.length >= 2) {
    const value = parseNumber(cells.at(-1));
    const label = cells.slice(0, -1).join(" ").trim();
    if (value !== undefined && label !== "") return { labels: [label], values: [value] };
  }

  const pair = LABEL_AND_PERCENT_VALUE.exec(trimmed);
  const label = pair?.[1];
  const pairValue = pair?.[2];
  if (label !== undefined && pairValue !== undefined) {
    const value = parseNumber(pairValue);
    if (value !== undefined) return { labels: [label.trim()], values: [value] };
  }

  const value = parseNumber(trimmed);
  return value === undefined ? undefined : { labels: [String(index + 1)], values: [value] };
}

/** The points of one row, appended to `labels` and `values`. */
function appendRow(line: string, index: number, labels: string[], values: number[]): boolean {
  const point = readPoint(line, index);
  if (point === undefined) return false;
  labels.push(point.labels[0] ?? "");
  values.push(point.values[0] ?? 0);
  return true;
}

/** One value per row, each row a `Label value` pair. */
function readPoints(dataLines: readonly string[]): Points | undefined {
  const labels: string[] = [];
  const values: number[] = [];
  for (const [index, line] of dataLines.entries()) {
    if (skipped(line)) continue;
    if (!appendRow(line, index, labels, values)) return undefined;
  }
  return labels.length === 0 ? undefined : { labels, values };
}

/** A sparkline: rows of bare numbers, or `Label value` rows. */
function readSparkline(dataLines: readonly string[]): Points | undefined {
  const labels: string[] = [];
  const values: number[] = [];
  for (const [index, line] of dataLines.entries()) {
    if (skipped(line)) continue;
    const cells = line.trim().split(WHITESPACE).filter(Boolean);
    const numbers = cells.map(parseNumber);
    if (numbers.every((value) => value !== undefined)) {
      numbers.forEach((value, at) => {
        labels.push(String(index + at + 1));
        values.push(value ?? 0);
      });
      continue;
    }
    if (!appendRow(line, index, labels, values)) return undefined;
  }
  return labels.length === 0 ? undefined : { labels, values };
}

/** A `series:` chart: one row per label, one value per series. */
function readSeries(
  dataLines: readonly string[],
  names: readonly string[],
): { labels: readonly string[]; series: readonly ChartSeries[] } | undefined {
  const labels: string[] = [];
  const columns = names.map((): number[] => []);
  for (const line of dataLines) {
    if (skipped(line)) continue;
    const cells = fields(line.trim());
    const values = cells.slice(-names.length).map(parseNumber);
    if (values.length < names.length || values.some((value) => value === undefined)) {
      return undefined;
    }
    const label = cells.slice(0, -names.length).join(" ").trim();
    if (label === "") return undefined;
    labels.push(label);
    values.forEach((value, at) => columns[at]?.push(value ?? 0));
  }
  if (labels.length === 0) return undefined;
  return { labels, series: names.map((name, at) => ({ name, values: columns[at] ?? [] })) };
}

/** A heatmap: one row per label, one cell per number after the label. */
function readHeatmap(
  dataLines: readonly string[],
): { labels: readonly string[]; rows: readonly (readonly number[])[] } | undefined {
  const labels: string[] = [];
  const rows: (readonly number[])[] = [];
  for (const line of dataLines) {
    if (skipped(line)) continue;
    const cells = fields(line.trim());
    const values = cells.slice(1).map(parseNumber);
    const label = cells[0]?.trim() ?? "";
    if (label === "" || values.length === 0) return undefined;
    if (values.some((value) => value === undefined)) return undefined;
    labels.push(label);
    rows.push(values.map((value) => value ?? 0));
  }
  return labels.length === 0 ? undefined : { labels, rows };
}

/** A sparkline of one value per row, for the SVG renderer, which has no auto labels of its own. */
function numbered(numbers: readonly number[]): Points {
  return { labels: numbers.map((_, at) => String(at + 1)), values: numbers };
}

export function parseChartFence(source: string): ChartSpec | undefined {
  if (source.length > MAX_SOURCE_LENGTH) return undefined;
  const header = readHeader(source.split(/\r?\n/u));
  if (header === undefined) return undefined;

  if (header.kind === "heatmap") {
    // A heatmap row already holds one value per column, so a series line has no meaning.
    if (header.seriesNames.length > 0) return undefined;
    const heatmap = readHeatmap(header.dataLines);
    if (heatmap === undefined) return undefined;
    return {
      kind: header.kind,
      ...(header.title === undefined ? {} : { title: header.title }),
      labels: heatmap.labels.slice(0, MAX_HEATMAP_ROWS),
      series: [],
      heatmap: heatmap.rows.slice(0, MAX_HEATMAP_ROWS),
    };
  }

  if (header.seriesNames.length > 0) {
    // A pie is one whole, so several values per row have no drawing.
    if (header.kind === "pie" && header.seriesNames.length > 1) return undefined;
    const grouped = readSeries(header.dataLines, header.seriesNames);
    if (grouped === undefined) return undefined;
    return {
      kind: header.kind,
      ...(header.title === undefined ? {} : { title: header.title }),
      labels: grouped.labels.slice(0, MAX_POINTS),
      series: grouped.series.map((series) => ({
        name: series.name,
        values: series.values.slice(0, MAX_POINTS),
      })),
    };
  }

  const points =
    header.kind === "sparkline" ? readSparkline(header.dataLines) : readPoints(header.dataLines);
  if (points === undefined) return undefined;
  return {
    kind: header.kind,
    ...(header.title === undefined ? {} : { title: header.title }),
    labels: points.labels.slice(0, MAX_POINTS),
    series: [{ name: "", values: numbered(points.values).values.slice(0, MAX_POINTS) }],
  };
}
