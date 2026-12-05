/**
 * The colors a chart is drawn with, taken from the pi theme, so charts follow dark and light themes.
 *
 * The SVG keeps a transparent background and writes every color as a resolved hex, because `@resvg/resvg-js` resolves
 * no CSS variables.
 */
import type { ThemeToken } from "@earendil-works/pi-coding-agent";
import { type Color, colorToHex } from "@earendil-works/pi-tui";

export interface ChartPalette {
  readonly fg: string;
  readonly muted: string;
  readonly border: string;
  /** One color per series, in draw order. */
  readonly series: readonly string[];
}

/** The chart colors when no theme is at hand, such as a message drawn before a session started. */
export const DARK_PALETTE: ChartPalette = {
  fg: "#e5e5e7",
  muted: "#9a9aa2",
  border: "#3a3a42",
  series: ["#7aa2f7", "#bb9af7", "#9ece6a", "#e0af68", "#f7768e", "#7dcfff"],
};

/** The part of a pi theme a chart reads: its appearance, and the concrete color of each token. */
export interface ChartTheme {
  readonly appearance: "dark" | "light";
  readonly colors: Readonly<Partial<Record<ThemeToken, Color>>>;
}

/** The theme tokens the series colors come from, in draw order. */
const SERIES_TOKENS: readonly ThemeToken[] = [
  "accent",
  "borderAccent",
  "success",
  "warning",
  "error",
  "mdLink",
];

/** The hex of one theme token, or the fallback when the theme has no concrete color for it. */
function hex(theme: ChartTheme, token: ThemeToken, fallback: string): string {
  const color = theme.colors[token];
  return color === undefined ? fallback : colorToHex(color);
}

/** The chart palette of a pi theme. */
export function chartPalette(theme: ChartTheme): ChartPalette {
  const light = theme.appearance === "light";
  const fg = hex(theme, "text", light ? "#1a1a1a" : DARK_PALETTE.fg);
  return {
    fg,
    muted: hex(theme, "muted", light ? "#5c5c66" : DARK_PALETTE.muted),
    border: hex(theme, "borderMuted", light ? "#c8c8ce" : DARK_PALETTE.border),
    series: SERIES_TOKENS.map((token, at) => hex(theme, token, DARK_PALETTE.series[at] ?? fg)),
  };
}
