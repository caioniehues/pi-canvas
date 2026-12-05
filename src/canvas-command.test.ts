/**
 * `/canvas`: the settings menu pi shows for it, what a change writes, and what the next render draws.
 *
 * The test drives the command handler pi receives and pi-tui's own `SettingsList` the way a user's keys reach it, then
 * renders a real `AssistantMessageComponent` with the change in force. The agent directory is the harness's own.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { Text, type Component } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeCards } from "../cards.ts";
import { makeFigures } from "./figures/index.ts";
import { setCardGlyphMode } from "./cards/symbols.ts";
import { draw as drawCard, loadCards, plain as plainCard, settled } from "./cards/test-support.ts";
import {
  type CustomFactory,
  type Loaded,
  fakePi,
  kitty,
  pictureLines,
  plain,
  prepareTheme,
  renderReply,
  reply,
} from "./test-support.ts";

const DIAGRAM =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';
const FENCE = "```svg\n" + DIAGRAM + "\n```";
const TABLE = [
  "| Day | Requests |",
  "| --- | --- |",
  "| Mon | 12 |",
  "| Tue | 30 |",
  "| Wed | 41 |",
].join("\n");

let loaded: Loaded | undefined;

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
  setCardGlyphMode("unicode");
});

/** The menu pi shows, as the test drives it: the factory runs, the test renders and presses keys, then cancels. */
function canvasMenu(): {
  readonly driver: (factory: CustomFactory) => Promise<unknown>;
  lines(width: number): readonly string[];
  press(keys: string): void;
} {
  let component: Component | undefined;
  let finish: (() => void) | undefined;
  return {
    driver: async (factory: CustomFactory) => {
      const closed = new Promise<void>((resolve) => {
        finish = resolve;
      });
      component = factory({ requestRender: () => {} }, undefined, undefined, () => finish?.());
      await closed;
      return undefined;
    },
    lines: (width: number) => component?.render(width) ?? [],
    press: (keys: string) => component?.handleInput?.(keys),
  };
}

/** Runs `/canvas` and returns the menu while it is open, so the test can press keys in it. */
async function openCanvas(
  menu: ReturnType<typeof canvasMenu>,
): Promise<{ done: Promise<unknown> }> {
  prepareTheme();
  loaded = fakePi({ custom: menu.driver });
  makeFigures()(loaded.api);
  const command = loaded.command("canvas");
  if (command === undefined) throw new Error("canvas registered no /canvas command");
  const done = Promise.resolve(command.handler("", loaded.ctx));
  await vi.waitFor(() => expect(menu.lines(100).length).toBeGreaterThan(0));
  return { done };
}

/** What "/canvas" wrote, read back as the file the user would see. */
function written(agentDir: string): {
  figures: Record<string, unknown>;
  cards: Record<string, unknown>;
} {
  return JSON.parse(readFileSync(join(agentDir, "canvas.json"), "utf8")) as {
    figures: Record<string, unknown>;
    cards: Record<string, unknown>;
  };
}

describe("/canvas", () => {
  it("turns figures off, writes the file, and the next render follows it", async () => {
    kitty();
    const menu = canvasMenu();
    const { done } = await openCanvas(menu);
    expect(plain(menu.lines(100)).join("\n")).toContain("Figures");
    menu.press("\r");
    menu.press("\x1b");
    await done;
    expect(loaded?.agentDir).toBeDefined();
    expect(written(loaded?.agentDir ?? "").figures).toEqual({
      enabled: false,
      tableCharts: true,
      maxRows: 30,
    });
    expect(pictureLines(renderReply(reply(`Here:\n\n${FENCE}`), 80))).toHaveLength(0);
  });

  it("turns table charts off, writes the file, and the next render follows it", async () => {
    kitty();
    const menu = canvasMenu();
    const { done } = await openCanvas(menu);
    menu.press("\x1b[B");
    menu.press("\r");
    menu.press("\x1b");
    await done;
    expect(written(loaded?.agentDir ?? "").figures).toEqual({
      enabled: true,
      tableCharts: false,
      maxRows: 30,
    });
    expect(pictureLines(renderReply(reply(`Here:\n\n${TABLE}\n\nDone.`), 100))).toHaveLength(0);
    // The figures themselves stay on.
    expect(pictureLines(renderReply(reply(`Here:\n\n${FENCE}`), 80))).toHaveLength(1);
  });

  it("turns cards off, writes the file, and a new row is pi's own", async () => {
    kitty();
    const menu = canvasMenu();
    const { done } = await openCanvas(menu);
    expect(plain(menu.lines(100)).join("\n")).toContain("Cards");
    // Rows: figures.enabled, figures.tableCharts, figures.maxRows, cards.enabled, cards.icons.
    const cards = loadCards({ agentDir: loaded?.agentDir ?? "" });
    menu.press("\x1b[B");
    menu.press("\x1b[B");
    menu.press("\x1b[B");
    menu.press("\r");
    menu.press("\x1b");
    await done;

    expect(written(loaded?.agentDir ?? "").cards).toEqual({
      enabled: false,
      icons: "unicode",
      exclude: [],
    });
    const own: ToolRenderers = { renderCall: () => new Text("pi's own bash row", 0, 0) };
    expect(cards.renderer("bash", () => own)).toBe(own);
  });

  it("cycles card icons, writes the file, and a new row draws with the new set", async () => {
    kitty();
    const menu = canvasMenu();
    const { done } = await openCanvas(menu);
    const cards = loadCards({ agentDir: loaded?.agentDir ?? "" });
    // Four rows down reach cards.icons; Enter moves unicode to nerd.
    for (const _ of [0, 1, 2, 3]) menu.press("\x1b[B");
    menu.press("\r");
    menu.press("\x1b");
    await done;

    expect(written(loaded?.agentDir ?? "").cards).toEqual({
      enabled: true,
      icons: "nerd",
      exclude: [],
    });
    const lines = plainCard(drawCard(cards.card("bash"), settled({ command: "ls" }, "a.ts")));
    expect(lines).toContain("\uf00c");
  });

  it("shows no menu in a mode that has none", async () => {
    prepareTheme();
    const menu = canvasMenu();
    loaded = fakePi({ mode: "print", custom: menu.driver });
    makeFigures()(loaded.api);
    await loaded.command("canvas")?.handler("", loaded.ctx);
    expect(menu.lines(100)).toEqual([]);
  });
});

describe("the /canvas command", () => {
  let loads: Loaded[] = [];

  afterEach(async () => {
    for (const load of loads) await load.shutdown();
    loads = [];
  });

  /** A fresh pi, with one agent directory so a test's canvas.json stays its own. */
  function pi(): Loaded {
    const load = fakePi();
    loads.push(load);
    return load;
  }

  it("registers once when both entries load together", () => {
    const run = pi();
    makeFigures()(run.api);
    makeCards()(run.api);

    expect(run.registeredCommands).toEqual(["canvas"]);
    expect(run.command("canvas")).toBeDefined();
  });

  it("registers from the cards entry alone, so a cards-only setup has the menu", () => {
    const run = pi();
    makeCards()(run.api);

    expect(run.registeredCommands).toEqual(["canvas"]);
    expect(run.command("canvas")).toBeDefined();
  });

  it("registers from the figures entry alone", () => {
    const run = pi();
    makeFigures()(run.api);

    expect(run.registeredCommands).toEqual(["canvas"]);
  });

  it("registers once again after a reload, which makes a new load", async () => {
    const first = pi();
    makeFigures()(first.api);
    await first.shutdown();

    const second = pi();
    makeFigures()(second.api);
    makeCards()(second.api);

    expect(first.registeredCommands).toEqual(["canvas"]);
    expect(second.registeredCommands).toEqual(["canvas"]);
  });
});
