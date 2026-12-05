import { rgbColor } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { type ChartTheme, chartPalette } from "./palette.ts";
import type { ChartSpec } from "./spec.ts";
import { chartSvg } from "./svg.ts";

/** A subject with the shape of a pi theme: the appearance, and each token's concrete color. */
function theme(appearance: "dark" | "light", hexes: Record<string, string>): ChartTheme {
  const colors = Object.fromEntries(
    Object.entries(hexes).map(([token, hex]) => {
      const channels = (hex.slice(1).match(/../gu) ?? []).map((part) => Number.parseInt(part, 16));
      return [token, rgbColor(channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0)];
    }),
  );
  return { appearance, colors };
}

const DARK = theme("dark", {
  text: "#e5e5e7",
  muted: "#9a9aa2",
  borderMuted: "#3a3a42",
  accent: "#7aa2f7",
  borderAccent: "#bb9af7",
  success: "#9ece6a",
  warning: "#e0af68",
  error: "#f7768e",
  mdLink: "#7dcfff",
});
const LIGHT = theme("light", {
  text: "#1a1a1a",
  muted: "#5c5c66",
  borderMuted: "#c8c8ce",
  accent: "#3b6fd4",
  borderAccent: "#8a4fbf",
  success: "#3f8f2f",
  warning: "#a86a10",
  error: "#c02a4a",
  mdLink: "#1f7f9f",
});

const BAR: ChartSpec = {
  kind: "bar",
  labels: ["Jan", "Feb"],
  series: [{ name: "", values: [1, 2] }],
};

describe("a chart palette from a pi theme", () => {
  it("takes its text, muted, border and series colors from the theme", () => {
    const palette = chartPalette(DARK);
    expect(palette.fg).toBe("#e5e5e7");
    expect(palette.muted).toBe("#9a9aa2");
    expect(palette.border).toBe("#3a3a42");
    expect(palette.series).toEqual([
      "#7aa2f7",
      "#bb9af7",
      "#9ece6a",
      "#e0af68",
      "#f7768e",
      "#7dcfff",
    ]);
  });

  it("gives two themes two different palettes", () => {
    const dark = chartPalette(DARK);
    const light = chartPalette(LIGHT);
    expect(dark).not.toEqual(light);
    expect(dark.fg).not.toBe(light.fg);
    expect(dark.series).not.toEqual(light.series);
  });
});

describe("a chart drawn in a theme", () => {
  it("uses the colors of the theme it is given, and only those", () => {
    const dark = chartPalette(DARK);
    const light = chartPalette(LIGHT);
    const darkSvg = chartSvg(BAR, dark);
    const lightSvg = chartSvg(BAR, light);
    expect(darkSvg).toContain(dark.series[0]);
    expect(darkSvg).toContain(dark.muted);
    expect(lightSvg).toContain(light.series[0]);
    expect(lightSvg).toContain(light.muted);
    expect(darkSvg).not.toContain(light.series[0]);
    expect(lightSvg).not.toContain(dark.series[0]);
  });
});
