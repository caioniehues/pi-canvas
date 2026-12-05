# Effect for lifecycle, plain TypeScript for drawing

ADR 0002 kept canvas plain TypeScript. The live script output of the **Codemode card** adds a second process-global patch (`worker_threads.Worker`) whose hook slot each extension load binds and each `session_shutdown` clears. canvas now writes that lifecycle with Effect 4, as pi-fluid does: a scoped layer acquires the binding with `Effect.acquireRelease`, and the extension load owns the `ManagedRuntime` that disposes it.

This supersedes ADR 0002 for lifecycle code only. Drawing stays plain TypeScript: everything that runs inside pi's render calls (splitting replies, building chart SVG, rasterizing, drawing **Cards**, and the Worker subclass's message listener) stays synchronous and Effect-free.

## Considered Options

- **Plain TypeScript, as `bindFigures` does.** Rejected by the owner: new lifecycle code follows pi-fluid's Effect pattern.
- **Move every existing lifecycle (the figures patch, settings) to Effect at once.** Rejected for now: it changes working code that this decision does not need. Existing lifecycle code moves when a task touches it.

## Consequences

- `effect` is a runtime dependency of canvas, pinned to the version pi-fluid uses.
- Settings are still validated by hand at the trust boundary, not with `Schema`.
- The figures patch still binds its slot in plain TypeScript (`src/figures/patch.ts`), so canvas has two lifecycle styles until that code moves.
