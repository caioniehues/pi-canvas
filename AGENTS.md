## Agent skills

### Issue tracker

Issues live in GitHub Issues for caioniehues/pi-canvas (gh CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Code

Drawing code is plain TypeScript (ADR 0002); new lifecycle code (binding and clearing a hook slot per extension load) uses Effect 4, as pi-fluid does (ADR 0004). The per-frame code stays synchronous, and every prototype patch is installed once per process and dispatches through a hook slot (ADR 0001).

cards registers one tool renderer. It draws the tools canvas has a card for and returns `next()` for every other tool, so a tool that pi or another extension draws keeps that drawing. `mcp__*` tools are the one exception: pi's MCP extension draws those as one plain line, so canvas claims them for the Generic card. That covers a tool either way, connected or not, which is why a resumed session draws them like a live one.

Before you touch a pi internal (a patch target, the image API, tool-call events, the codemode sandbox), read `docs/pi-internals.md`, and update it when you find a line has moved.

## Toolchain

- `bun install` runs `prepare`, which installs the pre-commit hook that runs `bun run check`.
- `bun run check` runs tsgo (`tsc`), oxlint with warnings failing, the oxfmt check, knip (unused files, exports and
  dependencies; entries in `knip.json`), the docs checks (no word from a GLOSSARY `_Avoid_:` line; every file and
  line reference in `docs/pi-internals.md` still matches the installed pi) and the unit tests. CI runs the same command.
- `bun run e2e` runs `test/run.sh`: real pi with canvas loaded, the scripted mock model, tmux for what a user reads and
  a pty for the Kitty bytes a terminal consumes. It needs `pi` 1.8.x, `node`, `tmux` and `python3`; `check` does not run it.
- Unit tests sit next to their modules as `*.test.ts` and drive canvas through the seams the spec names, never through
  private helpers. `src/test-support.ts` holds the seam A harness: a real pi `AssistantMessageComponent` with the
  capability forced, a command registry for `/canvas`, and an agent directory of its own on every `fakePi()` call, so
  no test reads the user's `canvas.json`; it also reads the pixels of a PNG a Figure drew. `src/cards/test-support.ts`
  holds the seam B harness: the renderer `registerToolRenderer` resolves, driven with a row's arguments, result and
  lifecycle flags, and an agent directory of its own on every `loadCards()` call.
