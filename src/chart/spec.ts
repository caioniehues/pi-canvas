/**
 * The chart spec one Chart fence describes, and later one Table chart (see `GLOSSARY.md`).
 *
 * A chart is a kind, an optional title, one label per point, and one value per point in each series. A single-series
 * chart has one unnamed series; a grouped chart has one named series per line of the fence.
 */

export type ChartKind = "bar" | "line" | "scatter" | "sparkline" | "heatmap" | "pie";

export interface ChartSeries {
  readonly name: string;
  /** One value per label, in label order. */
  readonly values: readonly number[];
}

export interface ChartSpec {
  readonly kind: ChartKind;
  readonly title?: string;
  readonly labels: readonly string[];
  readonly series: readonly ChartSeries[];
  /** Heatmap cells only: one row of values per label. */
  readonly heatmap?: readonly (readonly number[])[];
}
