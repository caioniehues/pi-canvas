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

- The picture is at most the content width or 100 columns wide, at most `figures.maxRows` rows tall (30 by default),
  and is drawn again at the new size when the terminal width changes.
- A terminal without pictures, a source over 200 KB, a picture over 4 megapixels and an invalid SVG all keep the code
  pi would draw; a refused fence adds one line that says why.
- No SVG source loads anything from the disk or the network: external `href`s and `<foreignObject>` are dropped
  before drawing. An embedded `data:image/...` href stays, because it is part of the source and needs no file.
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
- A terminal without pictures shows the chart's Text fallback instead: the same shape, drawn in text.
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

A Markdown table whose first column holds labels and whose other columns hold numbers gets a chart after it, once the
reply is complete:

```md
| Day | Requests |
| --- | -------- |
| Mon | 12       |
| Tue | 30       |
| Wed | 41       |
```

- A table qualifies when its first column holds labels, at least one other column holds a number in 80% of its cells,
  and it has 2 to 40 rows. A cell may carry the unit `ms`, `%`, `$` or `k`.
- Labels in order (ISO dates, years, rising numbers) draw a line chart; other labels draw grouped bars.
- A column that holds no numbers is left out, and the table itself stays in the reply.
- The chart is added only when the reply is complete, so a growing table never redraws its chart.
- A terminal without pictures keeps the plain table.

In an interactive session whose terminal draws pictures, canvas adds one short section to the system prompt (at most
100 tokens, counted by `gpt-tokenizer`) that names these figures and the `chart` types, so the model writes them without
being asked. Print mode, RPC mode and a terminal without pictures get no hint and pay no tokens for it.

### With pi-fluid

pi-fluid reveals a reply a little behind the network, so a picture can arrive before the text above it. canvas holds
each Figure until pi-fluid reports that the text above it is fully shown, and the fence stays code until then. The
frame that finishes the text is the frame that draws the picture; canvas sets no timer of its own.

This needs a pi-fluid that publishes the read-only reveal signal (`globalThis.__piFluid.reveal`, version 1): pi-fluid
`main` from commit `0685227` on.

Without pi-fluid, a Figure appears as soon as its fence closes. An older pi-fluid publishes no signal, so canvas treats
it as absent: the pictures still draw, and they do not wait.

## Cards

Each tool call is drawn as a card for oh-my-pi: the call in the top border, the result in the body, and its facts in
the bottom border.

- While a `bash` call runs, the border is the accent color, a spinner turns and a timer counts.
- The command sits in the top border (its first line, cut to fit; `ctrl+o` shows all of it). Once the call settles, the
  last 10 output rows stay and the bottom border holds the wall time, the timeout (or `none` when the call set none)
  and `Exit` with the exit code (`Exit: 0` on success, `none` when the command never exited). A failed command draws a
  red border, an aborted one a yellow border.
- `read` is one line naming the range while it runs, then the lines numbered from the offset, with pi's
  continuation notice in the bottom border.
- `edit` previews the diff from the arguments while they stream, then draws pi's diff with `+added/-removed` in the
  header.
- `write` shows the file, its line count and the start of its content, highlighted by the file's language.
- `grep`, `find` and `ls` draw one header line with the counts and the results as a tree; grep groups its matches
  under the file names.
- `ctrl+o` (or a click in fullscreen mode) expands the card to the full output.
- `mcp__*` tools always get a Generic card: the arguments inline in the top border, and the result as a JSON tree or
  a four-line preview that `ctrl+o` expands. pi draws those tools as one plain line, so canvas keeps the card for a
  server that is connected and for a resumed session whose server is not.
- A codemode script gets a Codemode card: its opening `// comment` in the top border, one row per nested tool call
  with its status and time, and the totals in the bottom border. Consecutive edits to one file fold into one row with
  their diff, and failures stay in view. A script whose nested call failed draws a yellow border; the bottom border
  totals the actions, changed files and lines, failures and time. `ctrl+o` shows the script, every row, the full diffs
  and the full output. The card keeps its diffs in the session, so a resumed session draws the same rows. While the
  script runs, an Output section shows its newest `console.log` and `text()` lines as they arrive, which pi itself
  holds back until the script ends; expanded, it shows the last 200 lines, and the finished card shows the full output.
- The `code` tool of python-codemode's merged-tool prototype gets the same card for a JavaScript or TypeScript call;
  a Python call keeps the tool's own drawing.
- Any other tool that pi or another extension draws keeps its drawing; the Generic card fills only a gap nothing else
  draws, so canvas never hides a card another package draws.
- Icons are Unicode by default; `cards.icons` switches to Nerd Font icons or to plain ASCII, which also turns the
  frames and tree connectors into ASCII.

Cards take their colors from the pi theme and their padding from the `outputPad` setting. While cards are on, the
Prompt hint asks the model to start each codemode script, and each JavaScript or TypeScript `code` call, with a
`// title` comment, which becomes the card's title.

## Settings

canvas reads `canvas.json` in pi's agent directory: `~/.pi/agent`, or the directory `PI_CODING_AGENT_DIR` (and
`--agent-dir`) name.

```json
{
  "figures": {
    "enabled": true,
    "tableCharts": true,
    "maxRows": 30
  },
  "cards": {
    "enabled": true,
    "icons": "unicode",
    "exclude": []
  }
}
```

- `figures.enabled` (default `true`): off keeps pi's own drawing of every reply.
- `figures.tableCharts` (default `true`): off keeps a table of numbers a plain table.
- `figures.maxRows` (default `30`, a whole number from 1 to 60): the tallest a Figure is drawn.
- `cards.enabled` (default `true`): off keeps pi's own drawing of every tool.
- `cards.icons` (default `"unicode"`, or `"nerd"` and `"ascii"`): the symbols cards draw with; `ascii` also turns
  the frames and tree connectors into ASCII.
- `cards.exclude` (default `[]`): tool names that always keep pi's own drawing, such as `["bash"]`.

`/canvas` opens these settings in pi's settings list; each change is written to the file and the next reply or new
card row uses it, with no restart. The menu has one row for each of `figures.enabled`, `figures.tableCharts`,
`figures.maxRows`, `cards.enabled` and `cards.icons`; `cards.exclude` is a file-only setting. A missing file is not a problem: canvas uses the defaults.
One invalid value discards the whole file, so canvas uses the defaults and shows one warning. A file edited by hand
takes effect at the next `/reload`.

## Load it

From a checkout of this repository:

```sh
pi install /absolute/path/to/pi-canvas
```

`pi install` writes the package to `~/.pi/agent/settings.json`, and the package's manifest loads `figures.ts` and
`cards.ts` together. To add it by hand instead, put the checkout in `packages`:

```json
{
  "packages": ["/absolute/path/to/pi-canvas"]
}
```

To try it without changing your settings:

```sh
pi -e ./figures.ts -e ./cards.ts
```

Both extensions live in this one package and can be loaded on their own; `-e ./cards.ts` gives tool cards without
figures.

## Known limit

In regular (not fullscreen) mode, a picture placed directly can disappear from the terminal's own scrollback. Kitty
graphics terminals such as Ghostty and Rex do this ([can1357/oh-my-pi#17650](https://github.com/can1357/oh-my-pi/issues/17650)).
Fullscreen mode avoids it. It is pi's default mode, and this makes it explicit:

```json
{
  "tuiMode": "fullscreen"
}
```

## Develop

```sh
bun install          # also installs the pre-commit hook that runs `bun run check`
bun run check        # typecheck, lint (warnings fail), format check, unit tests
bun run e2e          # end-to-end: real pi in tmux and on a pty, with the scripted mock model
```

The bundled font is a DejaVu Sans subset; its licence is in `assets/fonts/LICENSE-DejaVu.txt`.
