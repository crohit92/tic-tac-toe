// Tests the cycle rule of `.dependency-cruiser.cjs` (ENG-45, ADR 0009) against fixtures.
// The fixtures live outside shared/, server/ and client/, so `check:deps` never scans them.
import { expect, test } from "bun:test";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const depcruise = join(root, "node_modules", ".bin", "depcruise");

function cruise(target: string): { exitCode: number; output: string } {
  const result = Bun.spawnSync([depcruise, "--config", ".dependency-cruiser.cjs", target], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: result.exitCode,
    output: result.stdout.toString() + result.stderr.toString(),
  };
}

test("a runtime import cycle fails the cycle rule", () => {
  const { exitCode, output } = cruise("scripts/fixtures/cycles/a.ts");
  expect(exitCode).not.toBe(0);
  expect(output).toContain("no-circular-dependencies");
});

test("a cycle made only of type imports fails the cycle rule", () => {
  const { exitCode, output } = cruise("scripts/fixtures/cycles/type-a.ts");
  expect(exitCode).not.toBe(0);
  expect(output).toContain("no-circular-dependencies");
});

test("an acyclic import chain is not reported as a cycle", () => {
  const { output } = cruise("scripts/fixtures/acyclic");
  expect(output).not.toContain("no-circular-dependencies");
});
