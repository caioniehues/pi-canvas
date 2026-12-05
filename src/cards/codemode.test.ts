import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodemodeSandbox } from "@earendil-works/pi-codemode";
import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { Text, visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bgOf,
  draw,
  fgOf,
  loadCards,
  type LoadOptions,
  newRow,
  plain,
  preparePiTheme,
  type Row,
  running,
  settled,
  type SettledOptions,
  text,
} from "./test-support.ts";

preparePiTheme();

let originalAgentDir: string | undefined;

beforeEach(() => {
  originalAgentDir = process.env.PI_CODING_AGENT_DIR;
  // A fresh agent directory per test, so a canvas.json on this machine cannot change what a test reads.
  process.env.PI_CODING_AGENT_DIR = mkdtempSync(join(tmpdir(), "canvas-agent-"));
});

afterEach(() => {
  if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
});

/** A fresh extension load, so the live calls of one test never reach the next. */
function load(options: LoadOptions = {}) {
  const loaded = loadCards(options);
  return { ...loaded, codemode: loaded.card("codemode") };
}

/** The change entry pi-fast-tui writes too, so a session written by either package keeps its diffs. */
const CHANGES_ENTRY = "codemode-render-changes";

/** A file change as the entry carries it, in the format of pi's `renderDiff()`. */
function change(path: string, added: number, removed: number, diff: string) {
  return { path, added, removed, diff };
}

/** The edits the two tests below make to one file, as the in-memory log and the persisted entry carry them. */
const RETRY_PATH = "/project/src/retry.ts";
const RETRY_CHANGES = {
  "call-1/1": change(RETRY_PATH, 1, 1, "+10 const limit = 4000;\n-9 const limit = 2000;"),
  "call-1/2": change(RETRY_PATH, 1, 0, "+11 const backoff = 2;"),
};

/** Two consecutive edits to one file, as pi's record keeps them. */
function retryEdits() {
  return {
    calls: [
      record(1, "edit", { path: RETRY_PATH, edits: [] }, { durationMs: 120 }),
      record(2, "edit", { path: RETRY_PATH, edits: [] }, { durationMs: 120 }),
    ],
    complete: true,
  };
}

/** A finished script: pi sends the header as one text block and the output as the next. */
function finished(
  code: string,
  output: string,
  options: SettledOptions = {},
): ReturnType<typeof settled> {
  const row = settled({ code }, "", options);
  row.result = {
    content: [
      text("Script completed\nWall time 0.0 seconds\nOutput:\n"),
      ...(output ? [text(output)] : []),
    ],
    details: options.details,
    nestedCalls: options.nestedCalls,
  };
  return row;
}

/** A load whose script `call-1` ran one nested `make lint` call and then ended, as a live session reports it. */
async function finishedLiveRun() {
  const loaded = load();
  const nested = { toolCallId: "call-1/1", toolName: "bash", parentToolCallId: "call-1" };
  await loaded.emit("tool_execution_start", { ...nested, args: { command: "make lint" } });
  await loaded.emit("tool_execution_end", {
    ...nested,
    result: { content: [text("ok")] },
    isError: false,
    durationMs: 176,
  });
  await loaded.emit("tool_execution_end", {
    toolCallId: "call-1",
    toolName: "codemode",
    result: { content: [text("done")] },
    isError: false,
    durationMs: 300,
  });
  return loaded;
}

/** The body rows of a drawn card, which start with the frame's left border. */
function bodyRows(lines: readonly string[]): string[] {
  return plain(lines)
    .split("\n")
    .filter((line) => line.startsWith(" │"));
}

/** The action rows without the frame border, the tree branch and the status icon: what each row says. */
function actionRows(lines: readonly string[]): string[] {
  return bodyRows(lines)
    .map((line) => line.slice(3, -2))
    .filter((line) => line.startsWith("├─ ") || line.startsWith("└─ "))
    .map((line) => line.slice(5).trimEnd());
}

/** The action rows without the time each call took, which the two sources report in their own way. */
function summaries(rows: readonly string[]): string[] {
  return rows.map((row) => row.replace(/\s+\d+(\.\d+)?(ms|s)$/, ""));
}

/** The title request a run with this canvas.json sends, or undefined when it sends none. */
async function titleHintWith(
  settings: unknown,
  activeTools?: readonly string[],
): Promise<string | undefined> {
  // With cards off the codemode tool resolves to pi's drawing, so the load is used only for its events.
  const { emit } = loadCards({ canvas: settings, activeTools });
  const options = { sections: {} as Record<string, string>, forceSystemPrompt: undefined };
  await emit("before_agent_start", {
    type: "before_agent_start",
    messageType: "user",
    prompt: "raise the retry limits",
    systemPrompt: "You are pi.",
    systemPromptOptions: options,
  });
  return options.sections.codemode_titles;
}

/** One nested call, as the finished call's record keeps it. */
function record(
  id: number,
  name: string,
  args: Record<string, unknown>,
  extra: { status?: "ok" | "error"; durationMs?: number; error?: string } = {},
) {
  return {
    id: `call-1/${id}`,
    name,
    arguments: args,
    status: extra.status ?? ("ok" as const),
    durationMs: extra.durationMs ?? 0,
    ...(extra.error === undefined ? {} : { error: extra.error }),
  };
}

describe("codemode card", () => {
  it("shows the script's opening comment as the title", () => {
    const { codemode } = load();
    const row = finished("// Raise the retry limits\nconst limit = 3;", "done");
    const lines = plain(draw(codemode, row, 80)).split("\n");

    expect(lines[0]).toContain("✔ Codemode: Raise the retry limits");
    expect(bodyRows(draw(codemode, row, 80)).some((line) => line.startsWith(" │ done"))).toBe(true);
  });

  it("draws one row per started nested call while the script runs, updated as events arrive", async () => {
    const { codemode, emit } = load();
    const row = running({ code: "// Raise the retry limits\nawait tools.bash('make')" });
    await emit("tool_execution_start", {
      type: "tool_execution_start",
      toolCallId: "call-1/1",
      toolName: "bash",
      args: { command: "make lint" },
      parentToolCallId: "call-1",
    });
    await emit("tool_execution_update", {
      type: "tool_execution_update",
      toolCallId: "call-1/1",
      toolName: "bash",
      args: { command: "make lint" },
      partialResult: { content: [text("compiling\nlinking")] },
      parentToolCallId: "call-1",
    });
    const live = plain(draw(codemode, row, 80));

    expect(live).toContain("$ make lint");
    expect(live).toContain("linking");
    expect(live).toMatch(
      /[\u280b\u2819\u2839\u2838\u283c\u2834\u2826\u2827\u2807\u280f] \$ make lint/,
    );

    await emit("tool_execution_end", {
      type: "tool_execution_end",
      toolCallId: "call-1/1",
      toolName: "bash",
      result: { content: [text("ok")] },
      isError: false,
      durationMs: 176,
      parentToolCallId: "call-1",
    });
    const ended = plain(draw(codemode, row, 80));

    expect(ended).toContain("$ make lint");
    expect(ended).toContain("176ms");
  });

  it("draws the same rows from the finished nestedCalls record alone, with no events", async () => {
    const live = load();
    const row = running({ code: "// Raise the retry limits" });
    await live.emit("tool_execution_start", {
      type: "tool_execution_start",
      toolCallId: "call-1/1",
      toolName: "bash",
      args: { command: "make lint" },
      parentToolCallId: "call-1",
    });
    await live.emit("tool_execution_start", {
      type: "tool_execution_start",
      toolCallId: "call-1/2",
      toolName: "read",
      args: { path: "src/a.ts", offset: 1, limit: 5 },
      parentToolCallId: "call-1",
    });
    const drawnLive = summaries(actionRows(draw(live.codemode, row, 80)));

    const finishedRun = load();
    const settledRow = finished("// Raise the retry limits", "", {
      nestedCalls: {
        calls: [
          record(1, "bash", { command: "make lint" }),
          record(2, "read", { path: "src/a.ts", offset: 1, limit: 5 }),
        ],
        complete: true,
      },
    });
    const drawnFinal = summaries(actionRows(draw(finishedRun.codemode, settledRow, 80)));

    expect(drawnLive).toEqual(["$ make lint", "read src/a.ts:1-5"]);
    expect(drawnFinal).toEqual(drawnLive);
  });

  it("keeps a live script's rows once it ends, when pi's result carries no nestedCalls record", async () => {
    const { codemode } = await finishedLiveRun();
    // A live run ends with the result of tool_execution_end; only a rebuilt chat passes the record.
    const drawn = plain(draw(codemode, finished("// Lint the project", ""), 80));

    expect(drawn).toMatch(/\u2714 \$ make lint/);
    expect(drawn).toContain("176ms");
  });

  it("forgets a finished live script's rows when a new session starts", async () => {
    const { codemode, start } = await finishedLiveRun();
    await start();

    expect(plain(draw(codemode, finished("// Lint the project", ""), 80))).not.toContain(
      "$ make lint",
    );
  });

  it("folds two consecutive edits to one file into one row with their combined diff", async () => {
    const { codemode, emit } = load();
    const path = "/project/src/retry.ts";
    const results = [
      {
        patch:
          "--- src/retry.ts\n+++ src/retry.ts\n@@ -9,2 +9,2 @@\n const retries = 3;\n-const limit = 2000;\n+const limit = 4000;",
      },
      { diff: "+11 const backoff = 2;" },
    ];
    for (const [index, result] of results.entries()) {
      const id = `call-1/${index + 1}`;
      const args = { path, edits: [{ oldText: "limit = 2000", newText: "limit = 4000" }] };
      await emit("tool_execution_start", {
        type: "tool_execution_start",
        toolCallId: id,
        toolName: "edit",
        args,
        parentToolCallId: "call-1",
      });
      await emit("tool_execution_end", {
        type: "tool_execution_end",
        toolCallId: id,
        toolName: "edit",
        result: { content: [text("ok")], details: { path, ...result } },
        isError: false,
        durationMs: 120,
        parentToolCallId: "call-1",
      });
    }
    const row = finished("// Raise the retry limits", "", {
      nestedCalls: {
        calls: [
          record(1, "edit", { path, edits: [] }, { durationMs: 120 }),
          record(2, "edit", { path, edits: [] }, { durationMs: 120 }),
        ],
        complete: true,
      },
    });
    const drawn = plain(draw(codemode, row, 80));

    expect(drawn.match(/src\/retry\.ts/g)).toHaveLength(1);
    expect(drawn).toContain("2 edits");
    expect(drawn).toContain("const backoff = 2;");
    expect(drawn).toContain("+2");
    expect(drawn).toContain("\u22121");
  });

  it("draws folded edits from the restored change entry alone, with no events", async () => {
    const { codemode, start } = load({
      entries: [
        {
          type: "custom",
          id: "entry-1",
          parentId: null,
          timestamp: "2026-01-01T00:00:00.000Z",
          customType: CHANGES_ENTRY,
          data: { toolCallId: "call-1", changes: RETRY_CHANGES },
        },
      ],
    });
    // A resumed session: the entry arrives at session_start, and no nested event ever fires.
    await start();
    const row = finished("// Raise the retry limits", "", { nestedCalls: retryEdits() });
    const drawn = plain(draw(codemode, row, 80));
    const bottom = drawn.split("\n").at(-1) ?? "";

    expect(drawn.match(/src\/retry\.ts/g)).toHaveLength(1);
    expect(drawn).toContain("2 edits");
    expect(drawn).toContain("const limit = 4000;");
    expect(drawn).toContain("const backoff = 2;");
    expect(bottom).toContain("2 actions");
    expect(bottom).toContain("1 file");
    expect(bottom).toContain("+2");
    expect(bottom).toContain("\u22121");
  });

  it("persists a finished script's changes, so a later session draws the same rows", async () => {
    const { emit, appended } = load();
    const results = [
      {
        patch:
          "--- src/retry.ts\n+++ src/retry.ts\n@@ -9,2 +9,2 @@\n const retries = 3;\n-const limit = 2000;\n+const limit = 4000;",
      },
      { diff: "+11 const backoff = 2;" },
    ];
    for (const [index, result] of results.entries()) {
      const id = `call-1/${index + 1}`;
      await emit("tool_execution_start", {
        type: "tool_execution_start",
        toolCallId: id,
        toolName: "edit",
        args: { path: RETRY_PATH, edits: [] },
        parentToolCallId: "call-1",
      });
      await emit("tool_execution_end", {
        type: "tool_execution_end",
        toolCallId: id,
        toolName: "edit",
        result: {
          content: [text("ok")],
          details: { path: RETRY_PATH, ...result },
        },
        isError: false,
        durationMs: 120,
        parentToolCallId: "call-1",
      });
    }
    await emit("tool_execution_end", {
      type: "tool_execution_end",
      toolCallId: "call-1",
      toolName: "codemode",
      result: { content: [text("done")] },
      isError: false,
      durationMs: 300,
    });

    expect(appended).toHaveLength(1);
    const entry = appended[0] as {
      customType: string;
      data: { toolCallId: string; changes: Record<string, unknown> };
    };
    expect(entry.customType).toBe(CHANGES_ENTRY);
    expect(entry.data.toolCallId).toBe("call-1");
    expect(Object.keys(entry.data.changes)).toEqual(["call-1/1", "call-1/2"]);
    expect(entry.data.changes["call-1/2"]).toMatchObject({
      path: RETRY_PATH,
      added: 1,
      removed: 0,
    });
  });

  it("draws a failed nested call and a warning border, and totals the run in the bottom border", async () => {
    const { codemode, emit } = load();
    const calls = [
      { id: "call-1/1", name: "bash", args: { command: "make lint" }, isError: false },
      { id: "call-1/2", name: "read", args: { path: "src/missing.ts" }, isError: true },
    ];
    for (const call of calls) {
      await emit("tool_execution_start", {
        type: "tool_execution_start",
        toolCallId: call.id,
        toolName: call.name,
        args: call.args,
        parentToolCallId: "call-1",
      });
      await emit("tool_execution_end", {
        type: "tool_execution_end",
        toolCallId: call.id,
        toolName: call.name,
        result: { content: [text(call.isError ? "File not found: src/missing.ts" : "ok")] },
        isError: call.isError,
        durationMs: 20,
        parentToolCallId: "call-1",
      });
    }
    const row = finished("// Raise the retry limits", "recovered", {
      durationMs: 900,
      nestedCalls: {
        calls: [
          record(1, "bash", { command: "make lint" }, { durationMs: 20 }),
          record(
            2,
            "read",
            { path: "src/missing.ts" },
            {
              status: "error",
              durationMs: 20,
              error: "File not found: src/missing.ts",
            },
          ),
        ],
        complete: true,
      },
    });
    const lines = draw(codemode, row, 80);
    const drawn = plain(lines);

    expect(drawn.split("\n")[0]).toContain("\u26a0 Codemode: Raise the retry limits");
    expect(lines[0]).toContain(fgOf("warning"));
    expect(drawn).toMatch(/\u2718 read src\/missing\.ts/);
    expect(drawn).toContain("File not found: src/missing.ts");
    expect(drawn.split("\n").at(-1)).toContain("2 actions \u00b7 1 failed \u00b7 0.90s");
  });

  it("says an incomplete nestedCalls record is incomplete, not a full list", () => {
    const { codemode } = load();
    const row = finished("// Raise the retry limits", "", {
      nestedCalls: {
        calls: [
          record(1, "bash", { command: "echo 1" }),
          record(2, "bash", { command: "echo 2" }),
          record(3, "bash", { command: "echo 3" }),
        ],
        complete: false,
      },
    });
    const drawn = plain(draw(codemode, row, 80));

    expect(drawn).toContain("3 actions");
    expect(drawn).toContain("incomplete record");
  });

  it("shows the script, every row, the whole diff and the whole output once expanded", async () => {
    const { codemode, emit } = load();
    const path = "/project/src/retry.ts";
    const diff = Array.from({ length: 12 }, (_, index) => `+${index + 1} added ${index + 1}`).join(
      "\n",
    );
    const args = { path, edits: [] };
    await emit("tool_execution_start", {
      type: "tool_execution_start",
      toolCallId: "call-1/1",
      toolName: "edit",
      args,
      parentToolCallId: "call-1",
    });
    await emit("tool_execution_end", {
      type: "tool_execution_end",
      toolCallId: "call-1/1",
      toolName: "edit",
      result: { content: [text("ok")], details: { path, diff } },
      isError: false,
      durationMs: 10,
      parentToolCallId: "call-1",
    });
    const calls = [
      record(1, "edit", args),
      ...Array.from({ length: 10 }, (_, index) =>
        record(index + 2, "bash", { command: `echo ${index + 2}` }),
      ),
    ];
    const output = Array.from({ length: 6 }, (_, index) => `output ${index + 1}`).join("\n");
    const collapsed = finished("// Raise the retry limits\nconst limit = 3;", output, {
      nestedCalls: { calls, complete: true },
    });
    const drawnCollapsed = plain(draw(codemode, collapsed, 80));

    expect(drawnCollapsed).toContain("2 earlier actions");
    expect(drawnCollapsed).not.toContain("echo 3");
    expect(drawnCollapsed).toContain("added 8");
    expect(drawnCollapsed).not.toContain("added 9");
    expect(drawnCollapsed).toContain("output 3");
    expect(drawnCollapsed).not.toContain("output 4");

    collapsed.expanded = true;
    const drawnExpanded = plain(draw(codemode, collapsed, 80));

    expect(drawnExpanded).toContain("Script");
    expect(drawnExpanded).toContain("const limit = 3;");
    expect(drawnExpanded).toContain("Actions");
    expect(drawnExpanded).toContain("echo 10");
    expect(drawnExpanded).not.toContain("earlier actions");
    for (let line = 1; line <= 12; line++) {
      expect(drawnExpanded).toMatch(new RegExp(`added ${line}\\b`));
    }
    for (let line = 1; line <= 6; line++) expect(drawnExpanded).toContain(`output ${line}`);
    expect(drawnExpanded).not.toContain("more lines");
  });

  it("asks the model to title each script when cards are on", async () => {
    const { emit } = load();
    const options = { sections: {} as Record<string, string>, forceSystemPrompt: undefined };
    await emit("before_agent_start", {
      type: "before_agent_start",
      messageType: "user",
      prompt: "raise the retry limits",
      systemPrompt: "You are pi.",
      systemPromptOptions: options,
    });

    expect(options.sections.codemode_titles).toContain("// <what this script does>");
    expect(options.sections.codemode_titles).toContain("// @options:");
  });

  it("stays out with cards disabled, and still reaches the model with figures disabled", async () => {
    expect(await titleHintWith({ cards: { enabled: false } })).toBeUndefined();
    expect(await titleHintWith({ figures: { enabled: false } })).toContain(
      "// <what this script does>",
    );
  });

  it("asks for a title while only python-codemode's code tool is active", async () => {
    const hint = await titleHintWith({}, ["read", "code"]);

    expect(hint).toContain("// <what this script does>");
    expect(hint).toContain("`code` call");
    expect(hint).toContain("#!language");
  });

  it("stays out while neither codemode nor code is active", async () => {
    expect(await titleHintWith({}, ["read", "bash"])).toBeUndefined();
  });

  it("shows the last script lines while the model writes the script", () => {
    const { codemode } = load();
    const code = Array.from({ length: 12 }, (_, index) => `// step ${index + 1}`).join("\n");
    const drawn = plain(draw(codemode, newRow({ code }), 80));

    expect(drawn).toContain("step 12");
    expect(drawn).not.toContain("step 4");
    expect(drawn).toContain("12 lines");
  });

  it("points at the full output when pi truncated it", () => {
    const { codemode } = load();
    const row = finished("// Raise the retry limits", "the tail", {
      details: { calls: [], fullOutputPath: "/tmp/script-output.txt" },
    });
    const drawn = plain(draw(codemode, row, 80));

    expect(drawn).toContain("Full output: /tmp/script-output.txt");
  });

  it("keeps every line at the width it is given, wide characters included", () => {
    const { codemode } = load();
    const code = "// \u63d0\u9ad8\u91cd\u8bd5\u6b21\u6570\nconst limit = 3;";
    const output = "\u4f60\u597d\u4e16\u754c \ud83d\ude80".repeat(20);
    const row = finished(code, output, {
      nestedCalls: {
        calls: [
          record(1, "bash", { command: "echo \u4f60\u597d \ud83d\ude80" }),
          record(
            2,
            "read",
            { path: "src/\u4f60\u597d.ts" },
            { status: "error", error: "\u6ca1\u627e\u5230" },
          ),
        ],
        complete: true,
      },
    });
    for (const width of [8, 20, 40, 80, 120]) {
      for (const expanded of [false, true]) {
        row.expanded = expanded;
        const lines = draw(codemode, row, width);
        expect(lines.length, `${width} ${expanded}`).toBeGreaterThan(0);
        for (const line of lines) {
          expect(visibleWidth(line), `${width} ${expanded}`).toBe(width);
        }
      }
    }
  });

  it("draws no character outside ASCII in the ascii glyph set", () => {
    const { codemode } = load({ canvas: { cards: { icons: "ascii" } } });
    const row = finished("// Raise the retry limits\nconst limit = 3;", "done", {
      nestedCalls: {
        calls: [
          record(1, "bash", { command: "make lint" }),
          record(2, "read", { path: "src/missing.ts" }, { status: "error", error: "not found" }),
        ],
        complete: true,
      },
    });
    for (const expanded of [false, true]) {
      row.expanded = expanded;
      expect(plain(draw(codemode, row, 80))).not.toMatch(/[^\x20-\x7e\n]/);
    }
  });
});

/** A sandbox like the one pi's codemode tool runs a script in, with one tool the test finishes when it chooses. */
function gatedSandbox() {
  const { promise, resolve } = Promise.withResolvers<string>();
  const sandbox = new CodemodeSandbox({ tools: [{ name: "wait", execute: () => promise }] });
  return { sandbox, open: () => resolve("ok") };
}

/** Draws the row until its text matches, or gives up after `timeoutMs` (two seconds by default). */
async function drawUntil(
  renderers: ToolRenderers,
  row: Row,
  pattern: RegExp,
  timeoutMs = 2_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let screen = plain(draw(renderers, row, 80));
  while (!pattern.test(screen) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    screen = plain(draw(renderers, row, 80));
  }
  return screen;
}

describe("live script output", () => {
  it("shows what a running script printed before the script ends", async () => {
    const { codemode, emit } = load();
    const code =
      '// Count to two\nconsole.log("one");\ntext("one, as text");\nawait tools.wait({});\ntext("two");';
    await emit("tool_execution_start", {
      toolCallId: "call-1",
      toolName: "codemode",
      args: { code },
    });
    const { sandbox, open } = gatedSandbox();
    const run = sandbox.execute(code);
    const row = running({ code });

    const live = await drawUntil(codemode, row, /│ one, as text/);
    expect(live).toContain("Output");
    expect(live).toContain("│ one");
    expect(live).toContain("│ one, as text");
    expect(live).not.toContain("│ two");

    open();
    const result = await run;
    await sandbox.close();
    expect(result.ok).toBe(true);
    expect(await drawUntil(codemode, row, /│ two/)).toContain("│ two");
  });

  it("shows the newest output lines of a long run, with the count of earlier ones", async () => {
    const { codemode, emit } = load();
    const code = 'for (let i = 1; i <= 6; i++) console.log("line " + i);\nawait tools.wait({});';
    await emit("tool_execution_start", {
      toolCallId: "call-1",
      toolName: "codemode",
      args: { code },
    });
    const { sandbox, open } = gatedSandbox();
    const run = sandbox.execute(code);

    const live = await drawUntil(codemode, running({ code }), /line 6/);
    open();
    await run;
    await sandbox.close();
    expect(live).toContain("3 earlier lines");
    expect(live).not.toContain("│ line 3");
    expect(live).toContain("line 4");
  });

  it("counts every earlier line of a run that printed 100,000 lines, and keeps only a bounded tail", async () => {
    const { codemode, emit } = load();
    const code =
      'for (let i = 1; i <= 100000; i++) console.log("line " + i);\nawait tools.wait({});';
    await emit("tool_execution_start", {
      toolCallId: "call-1",
      toolName: "codemode",
      args: { code },
    });
    const { sandbox, open } = gatedSandbox();
    const run = sandbox.execute(code);

    const row = running({ code });
    const collapsed = await drawUntil(codemode, row, /line 100000/, 20_000);
    row.expanded = true;
    const expanded = plain(draw(codemode, row, 80));
    open();
    await run;
    await sandbox.close();
    expect(collapsed).toContain("99997 earlier lines, showing 3 of 100000");
    expect(collapsed).toContain("│ line 99998");
    expect(expanded).toContain("│ line 100000");
    expect(expanded).not.toContain("│ line 1\n");
    expect(expanded).toMatch(/\d+ earlier lines left out/);
  }, 30_000);

  it("counts each line of a multi-line text() item", async () => {
    const { codemode, emit } = load();
    const code = 'text("first\\nsecond\\nthird\\nfourth");\nawait tools.wait({});';
    await emit("tool_execution_start", {
      toolCallId: "call-1",
      toolName: "codemode",
      args: { code },
    });
    const { sandbox, open } = gatedSandbox();
    const run = sandbox.execute(code);

    const live = await drawUntil(codemode, running({ code }), /│ fourth/);
    open();
    await run;
    await sandbox.close();
    expect(live).toContain("1 earlier line, showing 3 of 4");
    expect(live).not.toContain("│ first");
  });

  it("matches a script by its source when another script waits for its worker", async () => {
    const { codemode, emit } = load();
    const other = 'console.log("not mine");\nawait tools.wait({});';
    const code = '// @options: {"timeout_ms": 5000}\nconsole.log("mine");\nawait tools.wait({});';
    await emit("tool_execution_start", {
      toolCallId: "call-2",
      toolName: "codemode",
      args: { code: other },
    });
    await emit("tool_execution_start", {
      toolCallId: "call-1",
      toolName: "codemode",
      args: { code },
    });
    const { sandbox, open } = gatedSandbox();
    // The sandbox receives the source without its options line, as pi's codemode tool hands it over.
    const run = sandbox.execute('\nconsole.log("mine");\nawait tools.wait({});');

    const live = await drawUntil(codemode, running({ code }), /│ mine/);
    open();
    await run;
    await sandbox.close();
    expect(live).toContain("│ mine");
  });

  it("stops reading sandbox output once the session shuts down", async () => {
    const { codemode, emit } = load();
    const code = 'console.log("after shutdown");';
    await emit("session_shutdown", {});
    await emit("tool_execution_start", {
      toolCallId: "call-1",
      toolName: "codemode",
      args: { code },
    });
    const { sandbox } = gatedSandbox();
    await sandbox.execute(code);
    await sandbox.close();

    // The card still shows the script itself; only an Output section would carry what the script printed.
    expect(plain(draw(codemode, running({ code }), 80))).not.toContain("Output");
  });
});

describe("code tool", () => {
  it("draws a JavaScript call as a Codemode card titled by the script's comment", () => {
    const { card } = load();
    const row = finished("#!javascript\n// Read the config\nconst x = 1;", "done");
    const lines = plain(draw(card("code"), row, 80));

    expect(lines.split("\n")[0]).toContain("✔ Codemode: Read the config");
    expect(lines).not.toContain("#!javascript");
  });

  it("shows the live output of a TypeScript call, whose stripped source only the sandbox sees", async () => {
    const { card, emit } = load();
    const args = {
      language: "typescript",
      code: 'const n: number = 1;\nconsole.log("typed " + n);\nawait tools.wait({});',
    };
    await emit("tool_execution_start", { toolCallId: "call-1", toolName: "code", args });
    const { sandbox, open } = gatedSandbox();
    const run = sandbox.execute(
      'const n         = 1;\nconsole.log("typed " + n);\nawait tools.wait({});',
    );

    const live = await drawUntil(card("code"), running(args), /typed 1/);
    open();
    await run;
    await sandbox.close();
    expect(live).toContain("│ typed 1");
  });

  it("keeps the tool's own drawing for a Python call, on pi's tool background", () => {
    const { renderer } = load();
    const own: ToolRenderers = {
      renderCall: () => new Text("python call", 0, 0),
      renderResult: () => new Text("python result", 0, 0),
    };
    const code = renderer("code", () => own) as ToolRenderers;
    const row = settled({ code: "#!python\nprint(1)" }, "1");
    const lines = draw(code, row, 40);

    expect(plain(lines)).toBe(["", " python call", " python result", ""].join("\n"));
    expect(lines.every((line) => line.includes(bgOf("toolSuccessBg")))).toBe(true);
  });
});
