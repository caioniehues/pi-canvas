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
  fakePi,
  kitty,
  pictureLines,
  plain,
  renderReply,
  reply,
} from "../test-support.ts";

const DIAGRAM =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#3355ff"/></svg>';
const FENCE = "```svg\n" + DIAGRAM + "\n```";
const REPLY = `A diagram:\n\n${FENCE}\n\nDone.`;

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
});
