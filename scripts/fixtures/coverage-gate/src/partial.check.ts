// Test driver for the coverage fixture. Its name does not match bun's test-file pattern, so the
// repository's `bun test` never runs it; scripts/check-coverage.test.ts runs it explicitly.
import { expect, test } from "bun:test";
import { covered } from "./partial";

test("covered adds two numbers", () => {
  expect(covered(1, 2)).toBe(3);
});
