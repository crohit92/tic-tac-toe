// Tests the boundary and cycle rules of `.dependency-cruiser.cjs` (ENG-40, ENG-45, ADR 0009)
// against fixtures. The fixtures live under scripts/fixtures, so `check:deps` never scans them.
import { expect, test } from "bun:test";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const depcruise = join(root, "node_modules", ".bin", "depcruise");
const boundaries = join(root, "scripts", "fixtures", "boundaries");

// Runs from `cwd` so module paths match the repository layout (shared/, server/, client/).
function cruise(target: string, cwd = root): { exitCode: number; output: string } {
  const result = Bun.spawnSync(
    [depcruise, "--config", join(root, ".dependency-cruiser.cjs"), target],
    {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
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

test("a shared/ module that imports server/ fails the library rule", () => {
  const { exitCode, output } = cruise("shared", boundaries);
  expect(exitCode).not.toBe(0);
  expect(output).toContain("shared-does-not-reach-applications");
});

test("an acyclic import chain is not reported as a cycle", () => {
  const { output } = cruise("scripts/fixtures/acyclic");
  expect(output).not.toContain("no-circular-dependencies");
});
