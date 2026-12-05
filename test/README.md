# End-to-end checks

Real pi with canvas loaded, the scripted mock model, and a capture that proves a picture was sent to the terminal.
Run them after a change to the patch, the figure planner or the rasterizer, and after a pi update.

## Run

```sh
bun run e2e                   # every check file
test/run.sh t_picture_off.py  # one check file
```

Each check file prints one line per check and a summary, and exits non-zero when one fails. The suite needs `pi`
1.8.x on `PATH`, plus `tmux`, `python3`, `node` and an installed `node_modules` (`bun install`).

`t_reveal_order.py` also needs the real pi-fluid: point `PI_FLUID` at a pi-fluid checkout, such as
`PI_FLUID=$HOME/Projects/mine/pi-fluid bun run e2e`. Without it that one file is skipped, with
a line that says so.

## The two captures

A Kitty graphics terminal consumes the `ESC _ G` sequences that carry a picture and keeps no record of them, so
`tmux capture-pane` and `rex capture --format=vt` show the cells and never the sequence. The suite uses two captures,
each for what it can see:

- **`capture.py`, a pty the check owns**, keeps every byte pi wrote. `pi.pictures()` counts the `\x1b_Ga=T`
  transmissions, the sequences that carry a picture. Use it for anything about pictures.
- **`harness.py`, pi in a private tmux server**, gives the screen a user reads. `cap()` returns it and `wait_for()`
  waits for a pattern. Use it for anything about text: code, fallbacks, warnings.

pi turns pictures off when `TMUX` is set, so both captures force the capability with `PI_IMAGE_PROTOCOL=kitty`.

## Writing a check

`canvas_pi.py` starts pi with `figures.ts` and the mock provider loaded, and supplies the check's own agent dir:

- `script([{...}, ...])` writes one scripted reply per model turn and returns the prompt that asks for it.
- `pi.ask(script([{...}]), "Done.")` types the prompt, submits it, and waits for the reply text. pi takes text during
  startup but submits only when its editor is ready, so `ask()` presses Enter again until the reply arrives.
- `pi.ask_until(prompt, predicate)` does the same and returns the bytes at the moment the predicate first holds, so a
  check can read the screen at an instant instead of only at the end.
- A script step with `"chunked": true` delivers its text in bursts of 85 characters every 300 ms, as a provider does;
  a step without it arrives in one burst, before pi's first frame, which no pacing can shape.
- `write_fluid_settings({...})` writes `fluid.json` in the check's agent dir, so a check that loads pi-fluid pins its
  settings. `t_reveal_order.py` sets a 500 ms **reveal** latency there.
- `start(extra=...)` and `start_tmux(extra=...)` add `pi` arguments; `cards_args()` gives the `-e` for canvas's cards
  entry, `codemode_args()` gives the `-e` for pi's codemode extension (which `--no-extensions` drops) and the tools
  that turn it on, and `fluid_args()` gives the `-e` for the checkout in `PI_FLUID`.
- `pi.settle()` lets the last redraws arrive before `pi.pictures()` counts.
- `write_settings({"terminal": {"showImages": False}})` writes pi's settings for the checks that follow, so a check
  can prove what the same reply does with images off.
- `check(name, ok, detail)` records one result; `finish()` prints the summary and exits non-zero on a failure.

Isolation: `test/run.sh` gives each file a throwaway agent dir, tmux server and temp root, so your settings, sessions
and other extensions are untouched.

## Files

| file                 | checks                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `t_svg_picture.py`   | a reply with an SVG fence sends a Kitty picture; a reply without one sends none                                                  |
| `t_figures.py`       | a Chart fence, a table of numbers and a local image each send a Kitty picture                                                    |
| `t_card.py`          | a scripted bash call draws a framed Card with its output and its `Wall` fact                                                     |
| `t_codemode_live.py` | a running codemode script's Card shows the line it printed before a slow nested call, and the finished Card keeps the nested row |
| `t_picture_off.py`   | with `terminal.showImages` off, the same reply sends no picture and shows the fence code                                         |
| `t_settings.py`      | `canvas.json` read at load: figures off, a bad file's one warning, and `/canvas` changing it                                     |
| `t_reveal_order.py`  | with real pi-fluid pacing, the picture's Kitty bytes come after the text above it on screen                                      |

`t_reveal_order.py` proves canvas holds a Figure. The pacing itself is pi-fluid's own check (`t_pacing.py` there): with
`/smooth off` the reply draws as it arrives and this check passes without testing anything, which is why it pins
`stream.enabled` in `fluid.json`.
