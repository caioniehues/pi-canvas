/**
 * Fails when the code or docs use a word that GLOSSARY.md lists under `_Avoid_:`. Matches are whole words or
 * phrases, case-insensitive. Run by `bun run check`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const SCANNED = [
  "src",
  "test",
  "testkit",
  "scripts",
  "figures.ts",
  "cards.ts",
  "README.md",
  "AGENTS.md",
  "docs",
];
const SKIPPED = new Set(["node_modules", "fixtures", "__pycache__"]);

const avoided = readFileSync(join(root, "GLOSSARY.md"), "utf8")
  .split("\n")
  .filter((line) => line.startsWith("_Avoid_:"))
  .flatMap((line) => line.slice("_Avoid_:".length).split(","))
  .map((term) => term.trim())
  .filter((term) => term !== "");

function files(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path)
    .filter((name) => !SKIPPED.has(name))
    .flatMap((name) => files(join(path, name)));
}

const escape = (term: string): string => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = avoided.map((term) => ({
  term,
  pattern: new RegExp(`\\b${escape(term)}\\b`, "i"),
}));

const hits: string[] = [];
for (const file of SCANNED.flatMap((entry) => files(join(root, entry)))) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, index) => {
    for (const { term, pattern } of patterns) {
      if (pattern.test(line)) hits.push(`${relative(root, file)}:${index + 1}: "${term}"`);
    }
  });
}

if (hits.length > 0) {
  console.error(
    `GLOSSARY.md lists these words under _Avoid_; use the glossary term instead:\n${hits.join("\n")}`,
  );
  process.exit(1);
}
console.log(`glossary: ${avoided.length} avoided terms, none used`);
