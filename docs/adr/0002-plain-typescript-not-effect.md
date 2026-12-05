# Plain TypeScript, not Effect

Superseded for lifecycle code by ADR 0004. Drawing code still follows this decision.

The sibling package pi-fluid is built on Effect 4. canvas is plain TypeScript. Almost all of canvas runs synchronously inside pi's render calls (splitting replies, building chart SVG, rasterizing, drawing **Cards**), where Effect adds cost and nothing else (see pi-fluid ADR 0001). The code canvas adapts from oh-my-pi and pi-fast-tui is plain TypeScript, and agents often get Effect 4 APIs wrong.

## Consequences

- Lifecycle (installing the patch once, binding and clearing its hook slot on each `/reload`) is one small module that copies pi-fluid's hook-slot idea without Effect.
- Settings are validated by hand at the trust boundary (the settings file), not with `Schema`.
