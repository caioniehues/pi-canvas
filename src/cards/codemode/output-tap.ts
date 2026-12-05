/**
 * Live script output. pi's codemode sandbox runs each script in a `worker_threads` Worker and keeps the script's
 * `console.log` and `text()` output until the script ends, so a running Codemode card would show none of it. canvas
 * wraps the `Worker` class once per process and reads the `output` messages a sandbox worker posts as they arrive.
 * The wrapper dispatches through a hook slot on `globalThis` (ADR 0001); each extension load binds the slot through
 * a scoped Effect layer and its disposal clears it (ADR 0004).
 */
import { createRequire, syncBuiltinESMExports } from "node:module";
import type { Worker as NodeWorker, WorkerOptions } from "node:worker_threads";
import { Effect, Layer } from "effect";

/**
 * Called for each sandbox worker with the script it runs. Returns the function that takes the worker's output text,
 * or `undefined` when the script belongs to no call the extension follows.
 */
export type SandboxHook = (code: string) => ((text: string) => void) | undefined;

const SLOT = Symbol.for("pi-canvas.codemode-output");

interface Slot {
  hook?: SandboxHook | undefined;
  installed: boolean;
}

/** The hook slot: one per process, shared by every copy of this module. */
function slot(): Slot {
  const holder = globalThis as unknown as Record<symbol, Slot | undefined>;
  holder[SLOT] ??= { installed: false };
  return holder[SLOT];
}

/** The script a pi codemode sandbox worker runs, or `undefined` for any other worker. */
function sandboxScript(options: WorkerOptions | undefined): string | undefined {
  const data = options?.workerData as { code?: unknown; interrupt?: unknown } | undefined;
  // The sandbox hands its worker the script, the QuickJS module and an interrupt buffer.
  return typeof data?.code === "string" && data.interrupt instanceof SharedArrayBuffer
    ? data.code
    : undefined;
}

/** The text of one sandbox `output` message: `{ type: "output", item: { type: "text", text } }`. */
function outputText(message: unknown): string | undefined {
  const { type, item } = (message ?? {}) as { type?: unknown; item?: unknown };
  if (type !== "output") return undefined;
  const { type: kind, text } = (item ?? {}) as { type?: unknown; text?: unknown };
  return kind === "text" && typeof text === "string" ? text : undefined;
}

/**
 * Replaces `worker_threads.Worker` with a subclass, once per process. `syncBuiltinESMExports` carries the change to
 * the `import { Worker } from "node:worker_threads"` binding in pi's bundle, which reads it when a script starts.
 */
function installWorkerPatch(): void {
  const state = slot();
  if (state.installed) return;
  const threads = createRequire(import.meta.url)(
    "node:worker_threads",
  ) as typeof import("node:worker_threads");
  const Original = threads.Worker;
  threads.Worker = class extends Original {
    constructor(filename: string | URL, options?: WorkerOptions) {
      super(filename, options);
      const code = sandboxScript(options);
      const take = code === undefined ? undefined : slot().hook?.(code);
      if (take === undefined) return;
      (this as NodeWorker).on("message", (message: unknown) => {
        const text = outputText(message);
        if (text !== undefined) take(text);
      });
    }
  };
  syncBuiltinESMExports();
  state.installed = true;
}

/** Installs the Worker patch and binds `hook` for the life of the layer's scope. */
export const sandboxOutputLayer = (hook: SandboxHook): Layer.Layer<never> =>
  Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => {
        installWorkerPatch();
        slot().hook = hook;
      }),
      () =>
        Effect.sync(() => {
          if (slot().hook === hook) slot().hook = undefined;
        }),
    ),
  );
