# canvas

Figures and cards for [pi](https://pi.dev): diagrams and charts drawn in a reply, tool calls drawn as cards, in the
style of oh-my-pi. canvas changes what you see, never what the session or the model holds.

Built for pi 1.8.x. If a pi update moves an internal canvas patches, the affected part turns itself off with one
warning instead of breaking the session.

## Figures

A closed `svg` fence in an assistant reply becomes a picture:

````
```svg
<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80">
  <text x="10" y="40" font-size="24">Hello canvas</text>
</svg>
```
````

- The picture is at most the content width or 100 columns wide, at most 30 rows tall, and is drawn again at the new
  size when the terminal width changes.
- A terminal without pictures, a source over 200 KB, a picture over 4 megapixels and an invalid SVG all keep the code
  pi would draw; a refused fence adds one line that says why.
- No SVG source loads anything: external `href`s and `<foreignObject>` are dropped before drawing.
- Text draws with the system fonts plus a bundled fallback font.
- Ctrl+O, pi's own expand key, shows the source below each Figure and hides it again. The source is drawn as pi draws
  code, so it can be read and copied.

A closed `chart` fence becomes a chart, in pi-unicode-charts' format:

````
```chart
type: bar
title: Monthly net change
data:
Jan -8
Feb 5
Mar 12
Apr -3
```
````

- The types are `bar`, `line`, `scatter`, `sparkline`, `heatmap` and `pie`; `histogram` draws as `bar`. Values may be
  separated by whitespace, commas, tabs or pipes, and `%`, a negative value and a label of several words all read.
- A `series: Read, Write` line followed by one value per series on each row draws grouped bars, one line per series, or
  one color per series in the legend.
- Chart colors come from the active pi theme on a transparent background, so a chart follows a dark or a light theme.
- A terminal without pictures shows the chart as Unicode text instead.
- An invalid or unfinished Chart fence stays exactly as pi draws it: a chart never hides content.

A Markdown image whose target is a file on this machine is drawn as a picture too:

```md
![the plot](plots/trend.png)
```

- Absolute paths and paths relative to the session's working directory both work.
- PNG, JPEG, GIF (first frame) and WebP up to 10 MB. A larger file, a missing file and a file that is not an image keep
  the Markdown pi would draw and add one line that says why.
- A remote image is never fetched: an `http(s)` one stays a link.
- A terminal without pictures shows a one-line label with the file's name, size and dimensions.

Table charts and cards are the next tickets.

## Load it

```sh
pi -e ./figures.ts
```

Or add the checkout to `packages` in `~/.pi/agent/settings.json`.

## Known limit

In regular (not fullscreen) mode, a picture placed directly can disappear from the terminal's own scrollback. Kitty
graphics terminals such as Ghostty and Rex do this. Use fullscreen mode to keep pictures in the transcript.

## Develop

```sh
bun install          # also installs the pre-commit hook that runs `bun run check`
bun run check        # typecheck, lint (warnings fail), format check, unit tests
```

The bundled font is a DejaVu Sans subset; its licence is in `assets/fonts/LICENSE-DejaVu.txt`.
