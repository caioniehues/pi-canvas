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
- `pi.settle()` lets the last redraws arrive before `pi.pictures()` counts.
- `write_settings({"terminal": {"showImages": False}})` writes pi's settings for the checks that follow, so a check
  can prove what the same reply does with images off.
- `check(name, ok, detail)` records one result; `finish()` prints the summary and exits non-zero on a failure.

Isolation: `test/run.sh` gives each file a throwaway agent dir, tmux server and temp root, so your settings, sessions
and other extensions are untouched.

## Files

| file               | checks                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `t_svg_picture.py` | a reply with an SVG fence sends a Kitty picture; a reply without one sends none          |
| `t_picture_off.py` | with `terminal.showImages` off, the same reply sends no picture and shows the fence code |
