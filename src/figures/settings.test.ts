/**
 * canvas.json decides what a reply draws, and `/canvas` changes it without a restart.
 *
 * Seam A: a real pi `AssistantMessageComponent` with canvas installed. The file is the one pi's own agent directory
 * holds, and the harness points that directory at a throwaway one, so no test touches the user's `canvas.json`.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { makeFigures } from "./index.ts";
import {
  type Loaded,
  control,
  fakePi,
  kitty,
  pictureLines,
  pictures,
  plain,
  renderReply,
  reply,
} from "../test-support.ts";

const DIAGRAM =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';
const FENCE = "```svg\n" + DIAGRAM + "\n```";
const REPLY = `A diagram:\n\n${FENCE}\n\nDone.`;
const TABLE = [
  "| Day | Requests |",
  "| --- | --- |",
  "| Mon | 12 |",
  "| Tue | 30 |",
  "| Wed | 41 |",
].join("\n");
const TABLE_REPLY = `Here:\n\n${TABLE}\n\nDone.`;
/** One picture far taller than it is wide, so the row limit decides its height. */
const TALL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="2000"><rect width="100" height="2000" fill="#3355ff"/></svg>';
const TALL_REPLY = `\`\`\`svg\n${TALL}\n\`\`\``;

let loaded: Loaded | undefined;

/** Writes a canvas.json into an agent directory, as the user or "/canvas" does. */
function writeCanvas(agentDir: string, contents: unknown): void {
  writeFileSync(join(agentDir, "canvas.json"), JSON.stringify(contents));
}

/** Installs canvas the way pi loads it, with `canvas.json` already in place. */
function install(contents?: unknown): Loaded {
  loaded = fakePi();
  if (contents !== undefined) writeCanvas(loaded.agentDir, contents);
  makeFigures()(loaded.api);
  return loaded;
}

afterEach(async () => {
  await loaded?.shutdown();
  loaded = undefined;
});

describe("canvas.json", () => {
  it("draws the reply as pi draws it when figures are off", () => {
    kitty();
    const drawnByPi = plain(renderReply(reply(REPLY), 80));
    install({ figures: { enabled: false } });
    const drawnByCanvas = renderReply(reply(REPLY), 80);
    expect(plain(drawnByCanvas)).toEqual(drawnByPi);
    expect(pictureLines(drawnByCanvas)).toHaveLength(0);
    expect(drawnByPi.join("\n")).toContain("```svg");
  });

  it("draws no chart after a table when table charts are off", () => {
    kitty();
    install({ figures: { tableCharts: false } });
    const lines = renderReply(reply(TABLE_REPLY), 100);
    expect(pictureLines(lines)).toHaveLength(0);
    expect(plain(lines).join("\n")).toContain("Requests");
    // Only the table chart is off: the other figures still draw.
    expect(pictureLines(renderReply(reply(REPLY), 80))).toHaveLength(1);
  });

  it("keeps a tall picture to the rows maxRows names", () => {
    kitty();
    install({ figures: { maxRows: 12 } });
    const [picture] = pictures(renderReply(reply(TALL_REPLY), 200));
    expect(control(picture?.controls ?? "", "r")).toBeLessThanOrEqual(12);
  });
});

describe("a canvas.json that canvas cannot use", () => {
  it("gives the defaults and no warning when the file is missing", async () => {
    kitty();
    install();
    await loaded?.start();
    expect(loaded?.warnings).toEqual([]);
    expect(pictureLines(renderReply(reply(REPLY), 80))).toHaveLength(1);
  });

  it("gives one warning and the defaults when the file is malformed", async () => {
    kitty();
    loaded = fakePi();
    writeFileSync(join(loaded.agentDir, "canvas.json"), '{ "figures": ');
    makeFigures()(loaded.api);
    await loaded.start();
    await loaded.start();
    expect(loaded.warnings).toHaveLength(1);
    expect(loaded.warnings[0]).toContain("canvas.json");
    expect(pictureLines(renderReply(reply(REPLY), 80))).toHaveLength(1);
  });

  it("gives one warning and the defaults when a value has the wrong type", async () => {
    kitty();
    install({ figures: { enabled: false, maxRows: "12" } });
    await loaded?.start();
    expect(loaded?.warnings).toHaveLength(1);
    // The defaults are in force: figures are on, and the picture is 30 rows tall, not 12.
    const [picture] = pictures(renderReply(reply(TALL_REPLY), 200));
    expect(control(picture?.controls ?? "", "r")).toBe(30);
  });

  it("gives one warning and the defaults for each shape of invalid file", async () => {
    kitty();
    const files: unknown[] = [
      [],
      "canvas",
      { figures: [] },
      { figures: { enabled: 1 } },
      { figures: { tableCharts: null } },
      { figures: { maxRows: 61 } },
      { cards: { enabled: "yes" } },
      { cards: { icons: "emoji" } },
      { cards: { exclude: "bash" } },
      { cards: { exclude: [""] } },
    ];
    for (const contents of files) {
      const pi = fakePi();
      writeCanvas(pi.agentDir, contents);
      makeFigures()(pi.api);
      await pi.start();
      expect(pi.warnings).toHaveLength(1);
      // The defaults are in force: figures draw the fence.
      expect(pictureLines(renderReply(reply(REPLY), 80))).toHaveLength(1);
      await pi.shutdown();
    }
  });

  it("warns once for one file, even after a reload", async () => {
    kitty();
    const first = fakePi();
    writeCanvas(first.agentDir, { figures: { maxRows: 0 } });
    makeFigures()(first.api);
    await first.start();
    const second = fakePi({ agentDir: first.agentDir });
    makeFigures()(second.api);
    await second.start();
    expect(first.warnings).toHaveLength(1);
    expect(second.warnings).toEqual([]);
  });
});

describe("the agent directory", () => {
  it("is the one PI_CODING_AGENT_DIR names, so each directory keeps its own file", async () => {
    kitty();
    const off = fakePi();
    writeCanvas(off.agentDir, { figures: { enabled: false } });
    makeFigures()(off.api);
    expect(pictureLines(renderReply(reply(REPLY), 80))).toHaveLength(0);
    const on = fakePi();
    expect(process.env.PI_CODING_AGENT_DIR).toBe(on.agentDir);
    makeFigures()(on.api);
    expect(pictureLines(renderReply(reply(REPLY), 80))).toHaveLength(1);
    await off.shutdown();
  });
});
