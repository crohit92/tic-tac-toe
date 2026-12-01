// Component tests (build spec 8, ADR 0011). Plain bun test runs the non-component client tests.
import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.tsx"],
  },
});
