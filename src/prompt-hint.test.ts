/**
 * The Prompt hint, driven through the figures entry and pi's real `before_agent_start` shape: a run starts, the handler
 * edits `event.systemPromptOptions`, and the test reads the sections pi would build the system prompt from.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { countTokens } from "gpt-tokenizer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeFigures } from "./figures/index.ts";
import { type Loaded, type PiSettings, fakePi, kitty, noImages } from "./test-support.ts";

/** The options pi hands a `before_agent_start` handler, and what the handler leaves there. */
interface PromptOptions {
  readonly sections: Record<string, string>;
  forceSystemPrompt: string | undefined;
}

let loaded: Loaded | undefined;
/** The directory a test wrote a canvas.json into; every other test gets the harness's own empty one. */
let agentDir: string | undefined;

beforeEach(() => {
  // A fresh agent directory per test, so a canvas.json on this machine cannot change what a test reads.
  agentDir = undefined;
});

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
});

/** Writes canvas.json in a fresh agent directory, as a user would. */
function settingsFile(content: unknown): void {
  agentDir = mkdtempSync(join(tmpdir(), "canvas-agent-"));
  writeFileSync(join(agentDir, "canvas.json"), JSON.stringify(content));
}

/** Loads figures into a pi run of the given mode. */
function load(mode: "tui" | "rpc" | "json" | "print" = "tui", settings?: PiSettings): Loaded {
  kitty();
  const pi = fakePi({
    mode,
    ...(settings === undefined ? {} : { settings }),
    ...(agentDir === undefined ? {} : { agentDir }),
  });
  makeFigures()(pi.api);
  loaded = pi;
  return pi;
}

/** Starts a run and hands back the prompt options after the handler saw them. */
async function run(pi: Loaded, initial: Partial<PromptOptions> = {}): Promise<PromptOptions> {
  const options: PromptOptions = {
    sections: { ...initial.sections },
    forceSystemPrompt: initial.forceSystemPrompt,
  };
  await pi.emit("before_agent_start", {
    type: "before_agent_start",
    messageType: "user",
    prompt: "draw something",
    systemPrompt: "You are pi.",
    systemPromptOptions: options,
  });
  return options;
}

describe("the Prompt hint", () => {
  it("tells an interactive run with pictures which figures it can write", async () => {
    const options = await run(load());
    const hint = options.sections.canvas_figures;
    expect(hint).toBeDefined();
    for (const kind of ["svg", "chart", "table", "local image"]) {
      expect(hint).toContain(kind);
    }
    for (const fenceType of ["bar", "line", "scatter", "sparkline", "heatmap", "pie"]) {
      expect(hint).toContain(fenceType);
    }
  });

  it("stays out of a print-mode run", async () => {
    expect((await run(load("print"))).sections.canvas_figures).toBeUndefined();
  });

  it("stays out of an RPC-mode run", async () => {
    expect((await run(load("rpc"))).sections.canvas_figures).toBeUndefined();
  });

  it("stays out of a run whose terminal cannot draw pictures", async () => {
    const pi = load();
    noImages();
    expect((await run(pi)).sections.canvas_figures).toBeUndefined();
  });

  it("stays out when pi's showImages setting is off", async () => {
    const pi = load("tui", { terminal: { showImages: false } });
    await pi.start();
    expect((await run(pi)).sections.canvas_figures).toBeUndefined();
  });

  it("stays out with figures disabled, and drops a hint an earlier run left", async () => {
    settingsFile({ figures: { enabled: false } });
    const options = await run(load(), { sections: { canvas_figures: "stale" } });
    expect(options.sections).not.toHaveProperty("canvas_figures");
  });

  it("stays out when figures failed the internals check", async () => {
    const pi = fakePi();
    loaded = pi;
    makeFigures({ internals: { Image: undefined as never } })(pi.api);
    expect((await run(pi)).sections.canvas_figures).toBeUndefined();
  });

  it("is at most 100 tokens", async () => {
    const hint = (await run(load())).sections.canvas_figures ?? "";
    expect(hint.length).toBeGreaterThan(0);
    expect(countTokens(hint)).toBeLessThanOrEqual(100);
  });

  it("leaves out the Table chart sentence with table charts off, still within 100 tokens", async () => {
    settingsFile({ figures: { tableCharts: false } });
    const hint = (await run(load())).sections.canvas_figures ?? "";

    expect(hint).toContain("```chart");
    expect(hint).not.toContain("table");
    expect(countTokens(hint)).toBeLessThanOrEqual(100);
  });

  it("reaches a run with a forced system prompt, which bypasses the sections", async () => {
    const options = await run(load(), { forceSystemPrompt: "You are terse." });
    expect(options.forceSystemPrompt).toContain("```svg");
    expect(options.forceSystemPrompt).toContain("local image");
  });
});
