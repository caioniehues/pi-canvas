/**
 * Vitest global setup: every temp dir the unit tests make (agent dirs, image folders) goes under one fresh TMPDIR,
 * removed when the run ends, so test runs leave nothing in /tmp.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default function setup(): () => void {
  const root = mkdtempSync(join(tmpdir(), "canvas-vitest-"));
  process.env.TMPDIR = root;
  return () => rmSync(root, { recursive: true, force: true });
}
