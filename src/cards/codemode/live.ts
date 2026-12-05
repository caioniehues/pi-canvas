// Nested calls the codemode scripts of this session started, with the output they streamed, and the output a running
// script itself printed.

/** One nested call as pi's `tool_execution_*` events report it. */
export interface LiveCall {
  id: string;
  name: string;
  args: unknown;
  status: "running" | "ok" | "error";
  /** When the call started, so a running row can count its time. */
  startedAt: number;
  durationMs?: number | undefined;
  error?: string | undefined;
  /** Last line of output the call streamed. */
  tail?: string | undefined;
}

/** A running script: its source, for matching the sandbox worker that runs it, and the output it printed so far. */
interface LiveScript {
  /** The JavaScript the sandbox runs, or `undefined` when only the sandbox knows it (TypeScript after stripping). */
  code: string | undefined;
  /** True once a sandbox worker was matched to this script. */
  attached: boolean;
  /** The newest printed lines, at most `2 * LIVE_OUTPUT_LINES` between trims. */
  lines: string[];
  /** Every line the script printed, the ones trimmed off `lines` included. */
  total: number;
}

/** The newest lines of a running script's output that canvas keeps: the most an expanded card shows. */
const LIVE_OUTPUT_LINES = 200;

/** What a running script printed: its newest lines, and how many earlier lines are left out. */
export interface LiveOutput {
  lines: readonly string[];
  omitted: number;
}

/** A script source as the sandbox receives it: without the `// @options:` line. */
function sandboxSource(code: string): string {
  return code.replace(/^[ \t]*\/\/ @options:[^\n]*/, "").trim();
}

/** The nested calls and printed output of every running script, keyed by the id of the call that started it. */
export class LiveCalls {
  private readonly parents = new Map<string, Map<string, LiveCall>>();
  private readonly scripts = new Map<string, LiveScript>();

  /** Follows a script that started running, so its sandbox worker can be matched to it. */
  startScript(id: string, code: string | undefined): void {
    this.scripts.set(id, {
      code: code === undefined ? undefined : sandboxSource(code),
      attached: false,
      lines: [],
      total: 0,
    });
  }

  /**
   * The id of the script a new sandbox worker runs. The worker's source matches one script's source; when none
   * matches and exactly one script still waits for its worker, the worker is that script's.
   */
  attachScript(workerCode: string): string | undefined {
    const waiting = [...this.scripts].filter(([, script]) => !script.attached);
    const source = workerCode.trim();
    const match =
      waiting.find(([, script]) => script.code === source) ??
      (waiting.length === 1 ? waiting[0] : undefined);
    if (match === undefined) return undefined;
    match[1].attached = true;
    return match[0];
  }

  /** Adds one `console.log` or `text()` item of a running script, which can hold several lines. */
  appendOutput(id: string, text: string): void {
    const script = this.scripts.get(id);
    if (script === undefined) return;
    const lines = text.split("\n");
    script.lines.push(...lines.slice(-LIVE_OUTPUT_LINES));
    script.total += lines.length;
    // Trimming once the buffer doubles keeps each item's cost constant on average.
    if (script.lines.length > 2 * LIVE_OUTPUT_LINES) {
      script.lines.splice(0, script.lines.length - LIVE_OUTPUT_LINES);
    }
  }

  /** The newest `LIVE_OUTPUT_LINES` lines a running script printed, or `undefined` before its first line. */
  output(id: string): LiveOutput | undefined {
    const script = this.scripts.get(id);
    if (script === undefined || script.total === 0) return undefined;
    const lines = script.lines.slice(-LIVE_OUTPUT_LINES);
    return { lines, omitted: script.total - lines.length };
  }

  start(parentId: string, id: string, name: string, args: unknown): void {
    let calls = this.parents.get(parentId);
    if (calls === undefined) {
      calls = new Map();
      this.parents.set(parentId, calls);
    }
    calls.set(id, { id, name, args, status: "running", startedAt: Date.now() });
  }

  update(parentId: string, id: string, tail: string | undefined): void {
    const call = this.parents.get(parentId)?.get(id);
    if (call !== undefined && tail !== undefined) call.tail = tail;
  }

  end(
    parentId: string,
    id: string,
    status: "ok" | "error",
    durationMs: number | undefined,
    error: string | undefined,
  ): LiveCall | undefined {
    const call = this.parents.get(parentId)?.get(id);
    if (call === undefined) return undefined;
    call.status = status;
    call.durationMs = durationMs;
    call.error = error;
    return call;
  }

  /** The calls of a script in the order it started them. */
  list(parentId: string): LiveCall[] {
    return [...(this.parents.get(parentId)?.values() ?? [])];
  }

  /**
   * Forget what a script printed once it ends: its card draws the output from the result from now on. Its calls stay,
   * because pi's result for a live run carries no record of them.
   */
  endScript(parentId: string): void {
    this.scripts.delete(parentId);
  }

  /** Forget every script, as a new or resumed session needs. */
  clear(): void {
    this.parents.clear();
    this.scripts.clear();
  }
}
