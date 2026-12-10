import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "eval/**/*.test.ts", "tests/**/*.test.ts"],
    coverage: {
      reporter: ["text", "lcov"],
    },
  },
});