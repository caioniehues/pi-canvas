import { defineConfig } from "oxlint";

// Warnings fail the run, so a new warning stops the pre-commit hook. The lint script passes `--deny-warnings` too,
// because a config file cannot raise the severity of every rule oxlint reports at warning level.
export default defineConfig({
  categories: {
    correctness: "error",
    suspicious: "warn",
  },
});
