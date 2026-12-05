/**
 * Table charts: a Markdown table becomes the chart spec of the Figure canvas adds after it.
 *
 * A table qualifies when its first column holds labels, at least one other column holds a number in 80% of its cells
 * and it has 2 to 40 rows. A qualified table draws a line when its labels are in order and a bar chart otherwise, and
 * a column that holds no numbers is left out. Cells may carry the units `ms`, `%`, `$` and `k`.
 */
import type { ChartSeries, ChartSpec } from "./spec.ts";

/** The fewest and the most body rows a table chart is drawn for. */
const MIN_ROWS = 2;
const MAX_ROWS = 40;
/** The share of the cells of a column that must read as numbers for the column to be drawn. */
const NUMERIC_SHARE = 0.8;

/** A number with an optional sign, an optional `$`, thousands separators and one unit: `250ms`, `12%`, `$5`, `1.2k`. */
const NUMERIC_CELL = /^([+-]?)\$?(\d[\d,_]*(?:\.\d+)?)\s*(ms|%|k)?$/iu;
/** One cell of the line under a Markdown table header. */
const DELIMITER_CELL = /^:?-+:?$/u;
/** An ISO date, which is in order when the strings are: `2021-02-01` sorts after `2021-01-01`. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

/** A number a table cell holds, with its unit applied: `1.2k` is 1200, `12%` and `250ms` keep their value. */
function parseCellNumber(cell: string): number | undefined {
  const match = NUMERIC_CELL.exec(cell.trim());
  const digits = match?.[2];
  if (digits === undefined) return undefined;
  const sign = match?.[1] === "-" ? -1 : 1;
  const scale = match?.[3]?.toLowerCase() === "k" ? 1000 : 1;
  const value = Number(digits.replace(/[,_]/gu, "")) * sign * scale;
  return Number.isFinite(value) ? value : undefined;
}

/** The cells of one Markdown table row: split on the pipes that are not escaped. */
function splitCells(line: string): readonly string[] {
  const cells: string[] = [];
  let cell = "";
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === "\\" && line[index + 1] === "|") {
      cell += "|";
      index += 1;
      continue;
    }
    if (character === "|") {
      cells.push(cell);
      cell = "";
      continue;
    }
    cell += character;
  }
  cells.push(cell);
  // A row with an outer pipe has an empty cell at each end, which is not a column.
  if (line.trimStart().startsWith("|")) cells.shift();
  if (line.trimEnd().endsWith("|")) cells.pop();
  return cells.map((value) => value.trim());
}

/** One Markdown table of a reply, and where it sits. */
export interface MarkdownTable {
  /** The line of the header row. */
  readonly start: number;
  /** The line of the last row. */
  readonly end: number;
  /** The table as Markdown, header and delimiter rows included. */
  readonly markdown: string;
}

/**
 * The tables of a Markdown text, in order. A table is a header row, a delimiter row and the rows under them: the
 * rows stop at the first blank line or line without a pipe.
 */
export function findTables(text: string): readonly MarkdownTable[] {
  const lines = text.split("\n");
  const tables: MarkdownTable[] = [];
  for (let index = 0; index + 1 < lines.length; index++) {
    const table = tableAt(lines, index);
    if (table === undefined) continue;
    tables.push(table);
    index = table.end;
  }
  return tables;
}

/** The table whose header row is at `start`, or undefined when the two lines there are not a table. */
function tableAt(lines: readonly string[], start: number): MarkdownTable | undefined {
  const header = lines[start] ?? "";
  const delimiter = lines[start + 1] ?? "";
  const headerCells = splitCells(header);
  const delimiterCells = splitCells(delimiter);
  if (headerCells.length < 2 || delimiterCells.length !== headerCells.length) return undefined;
  if (!delimiterCells.every((cell) => DELIMITER_CELL.test(cell))) return undefined;
  if (!header.includes("|") || !delimiter.includes("|")) return undefined;
  let end = start + 1;
  while (end + 1 < lines.length) {
    const row = lines[end + 1] ?? "";
    if (row.trim() === "" || !row.includes("|")) break;
    end += 1;
  }
  return { start, end, markdown: lines.slice(start, end + 1).join("\n") };
}

/** Whether every label is in order: ISO dates, or numbers that rise. */
function ordered(labels: readonly string[]): boolean {
  if (labels.length < 2) return false;
  if (labels.every((label) => ISO_DATE.test(label))) {
    return labels.every((label, at) => at === 0 || label > (labels[at - 1] ?? ""));
  }
  const numbers = labels.map((label) => parseCellNumber(label));
  if (numbers.some((value) => value === undefined)) return false;
  return numbers.every((value, at) => at === 0 || (value ?? 0) > (numbers[at - 1] ?? 0));
}

/** The chart a table Markdown draws, or undefined when the table does not qualify. */
export function parseTableChart(markdown: string): ChartSpec | undefined {
  const lines = markdown.trim().split(/\r?\n/u);
  const header = splitCells(lines[0] ?? "");
  const rows = lines
    .slice(2)
    .filter((line) => line.trim() !== "")
    .map(splitCells);
  if (header.length < 2) return undefined;
  if (rows.length < MIN_ROWS || rows.length > MAX_ROWS) return undefined;
  const labels = rows.map((row) => row[0] ?? "");
  if (labels.some((label) => label === "")) return undefined;

  const columns: { name: string; values: (number | undefined)[] }[] = [];
  for (let column = 1; column < header.length; column++) {
    const values = rows.map((row) => parseCellNumber(row[column] ?? ""));
    const numbers = values.filter((value) => value !== undefined).length;
    if (numbers < rows.length * NUMERIC_SHARE) continue;
    columns.push({ name: header[column] || `Column ${column + 1}`, values });
  }
  if (columns.length === 0) return undefined;

  // A column may miss some of its cells: the chart keeps the rows where every drawn column has a number.
  const kept = rows.flatMap((_, row) =>
    columns.every((column) => column.values[row] !== undefined) ? [row] : [],
  );
  if (kept.length < MIN_ROWS) return undefined;
  const keptLabels = kept.map((row) => labels[row] ?? "");
  const series: ChartSeries[] = columns.map((column) => ({
    name: column.name,
    values: kept.map((row) => column.values[row] ?? 0),
  }));
  return { kind: ordered(keptLabels) ? "line" : "bar", labels: keptLabels, series };
}
