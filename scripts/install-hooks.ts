/**
 * Installs the pre-commit hook that runs `bun run check`, from the `prepare` script that `bun install` runs.
 *
 * The hooks live in the common git directory, so a worktree gets the same hook as the main checkout. When the working
 * copy is not a git checkout, an installed package for example, there is nothing to hook and the script does nothing.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HOOK =
  "#!/bin/sh\n# Installed by `bun install` (scripts/install-hooks.ts).\nexec bun run check\n";

function hooksDir(): string | undefined {
  try {
    const path = execFileSync("git", ["rev-parse", "--git-path", "hooks"], { encoding: "utf8" });
    return path.trim();
  } catch {
    return undefined;
  }
}

const dir = hooksDir();
if (dir === undefined) {
  console.log("canvas: no git checkout, the pre-commit hook was not installed");
} else {
  const hook = join(dir, "pre-commit");
  mkdirSync(dir, { recursive: true });
  writeFileSync(hook, HOOK, "utf8");
  chmodSync(hook, 0o755);
  console.log(`canvas: pre-commit hook installed at ${hook}`);
}
