import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    passWithNoTests: false,
    globalSetup: ["test/vitest-temp.ts"],
  },
});
