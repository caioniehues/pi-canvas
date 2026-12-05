# Coding standards

The reviewer reads this file. Each rule is a judgement call that no check in `bun run check` can make; a rule that a
linter, tsgo, knip or a docs check can enforce belongs in that check instead.

## Tests

- **An absence assertion targets the drawn section, not a bare word.** A card shows the script or command it ran, so
  `expect(screen).not.toContain("two")` fails as soon as the source holds "two", and passes for the wrong reason
  when the source changes. Assert on what only that section draws: its row prefix (`"│ two"`) or its label
  (`"Output"`).
- **A test proves it can fail.** A new test of a patch, a hook or an event either failed before the fix, or the
  change description says which part of the code the author broke on purpose to see it fail.

## Process-global patches

- **A patch of a pi prototype or a Node module is installed once per process and dispatches through a hook slot**
  on `globalThis`, keyed by `Symbol.for("pi-canvas.<name>")` (ADR 0001). A second copy of the module, after `/reload`,
  binds the same slot instead of patching again.
- **Each extension load binds the slot and clears it on `session_shutdown`.** New lifecycle code does this with a
  scoped Effect layer (`Effect.acquireRelease`) run by a `ManagedRuntime` the load owns (ADR 0004); the release clears
  the slot only while it still holds this load's hook.
- **The code a patch runs per frame or per message stays synchronous and Effect-free** (ADR 0002 for drawing code).
- **Each patch target is in `docs/pi-internals.md`**, with the `path.js:N` reference that `bun run check` verifies.
