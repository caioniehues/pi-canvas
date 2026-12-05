/**
 * Checks the file and line references in docs/pi-internals.md against the pi installed in node_modules. Each
 * `path.js` or `path.d.ts` must exist in the `dist/` of a pi package; each `path.js:N` (or `:N-M`) must also name a
 * line range that holds a word of a code span written near it. A path may name its package (`pi-ai/dist/types.d.ts`).
 * The version the doc names must be the installed version. Run by `bun run check`; after a pi update, fix each line
 * it reports.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
/** The pi packages the doc cites; the first one carries the pi version. */
const NAMES = ["pi-coding-agent", "pi-tui", "pi-codemode", "pi-ai"];
const PACKAGES = NAMES.map((name) => join(root, "node_modules/@earendil-works", name));
const doc = readFileSync(join(root, "docs/pi-internals.md"), "utf8");
const problems: string[] = [];
/** How far, in characters, a code span may sit from a reference and still name what is on that line. */
const NEAR = 120;

const installed = JSON.parse(readFileSync(join(PACKAGES[0] ?? "", "package.json"), "utf8"))
  .version as string;
const named = /Checked against pi (\S+?)[ (]/.exec(doc)?.[1];
if (named !== installed)
  problems.push(`the doc says pi ${named}, node_modules has pi ${installed}`);

/**
 * The lines of `path` in each package whose `dist/` has it (`index.js` is in several). A `pi-x/dist/` prefix picks
 * that package; a bare `dist/` prefix is dropped.
 */
function sourceLines(path: string): string[][] {
  const prefix = /^(pi-[\w-]+)\/dist\/(.+)$/.exec(path);
  const packages = prefix ? PACKAGES.filter((_, index) => NAMES[index] === prefix[1]) : PACKAGES;
  const relative = prefix?.[2] ?? path.replace(/^dist\//, "");
  return packages
    .map((pkg) => join(pkg, "dist", relative))
    .filter((file) => existsSync(file))
    .map((file) => readFileSync(file, "utf8").split("\n"));
}

// Every reference must name a file that exists. One with a line number is also checked against the code spans written
// near it on the same line: at least one of their words must be on the line range it names.
let checked = 0;
for (const line of doc.split("\n")) {
  for (const match of line.matchAll(/`([\w/.-]+\.(?:d\.ts|js))(?::(\d+)(?:-(\d+))?)?`/g)) {
    const [reference, path = "", first, last] = match;
    const sources = sourceLines(path);
    if (sources.length === 0) {
      problems.push(`${reference}: no ${path} in the dist/ of ${NAMES.join(", ")}`);
      continue;
    }
    checked++;
    if (first === undefined) continue;
    const at = match.index ?? 0;
    const words = [...line.matchAll(/`([^`]+)`/g)]
      .filter(
        (span) => Math.abs((span.index ?? 0) - at) <= NEAR && !/\.(?:js|ts):\d/.test(span[1] ?? ""),
      )
      .flatMap((span) => span[1]?.match(/[A-Za-z_$][\w$]{2,}/g) ?? []);
    const ranges = sources.map((lines) =>
      lines.slice(Number(first) - 1, Number(last ?? first)).join("\n"),
    );
    if (
      !ranges.some((range) =>
        words.some((word) => range.toLowerCase().includes(word.toLowerCase())),
      )
    ) {
      problems.push(
        `${reference}: none of ${words.join(", ") || "(no code span nearby)"} is on that line`,
      );
    }
  }
}

if (problems.length > 0) {
  console.error(`docs/pi-internals.md is out of date:\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`pi-internals: ${checked} file references match pi ${installed}`);
