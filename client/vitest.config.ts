// Client tests (build spec 8, ADR 0011). All client tests run here, so bun test does not measure the client.
// Coverage gate (ADR 0011 section 11.3, ENG-20 to ENG-22): 80% for lines, branches, functions and statements.
import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // Test files and test helpers are not measured (ENG-22). main.tsx is the bootstrap that mounts the app.
      exclude: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/main.tsx"],
      reporter: ["text", "lcov"],
      reportsDirectory: "coverage",
      thresholds: { lines: 80, branches: 80, functions: 80, statements: 80 },
    },
  },
});
