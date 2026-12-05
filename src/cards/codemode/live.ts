// Nested calls a codemode script started in this session, with the output they streamed so far.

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

/** The nested calls of every script, keyed by the id of the codemode call that started them. */
export class LiveCalls {
  private readonly parents = new Map<string, Map<string, LiveCall>>();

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

  /** Forget one finished script, so its rows come from the call's record from now on. */
  drop(parentId: string): void {
    this.parents.delete(parentId);
  }

  /** Forget every script, as a new or resumed session needs. */
  clear(): void {
    this.parents.clear();
  }
}
