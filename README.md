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

- A remote image is never fetched: an `http(s)` one stays a link.
- A terminal without pictures shows a one-line label with the file's name, size and dimensions.

Chart fences and table charts are the next tickets.

## Cards

Each tool call is drawn as a card for oh-my-pi: the call in the top border, the result in the body, and its facts in
the bottom border.

- While a `bash` call runs, the border is the accent color, a spinner turns and a timer counts.
- Once it settles, the last 10 output rows stay, and the bottom border holds the wall time, the timeout and the exit
  code. A failed command draws a red border, an aborted one a yellow border.
- `read` is one line naming the range while it runs, then the lines numbered from the offset, with pi's
  continuation notice in the bottom border.
- `edit` previews the diff from the arguments while they stream, then draws pi's diff with `+added/-removed` in the
  header.
- `write` shows the file, its line count and the start of its content, highlighted by the file's language.
- `grep`, `find` and `ls` draw one header line with the counts and the results as a tree; grep groups its matches
  under the file names.
- `ctrl+o` (or a click in fullscreen mode) expands the card to the full output.
- A tool that canvas has no card for keeps the drawing pi or another extension gives it.

Cards take their colors from the pi theme and their padding from the `outputPad` setting. Codemode and the generic
card are the next tickets.

## Load it

```sh
pi -e ./figures.ts -e ./cards.ts
```

Or add the checkout to `packages` in `~/.pi/agent/settings.json`. Both extensions live in this one package and can be
loaded on their own.

## Known limit

In regular (not fullscreen) mode, a picture placed directly can disappear from the terminal's own scrollback. Kitty
graphics terminals such as Ghostty and Rex do this. Use fullscreen mode to keep pictures in the transcript.

## Develop

```sh
bun install          # also installs the pre-commit hook that runs `bun run check`
bun run check        # typecheck, lint (warnings fail), format check, unit tests
```

The bundled font is a DejaVu Sans subset; its licence is in `assets/fonts/LICENSE-DejaVu.txt`.
