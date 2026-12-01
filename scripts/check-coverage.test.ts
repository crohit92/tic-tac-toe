// Tests the coverage gate (ENG-20, ADR 0012 section 12.4) against a fixture that is below 80%.
// The fixture lives under scripts/fixtures/coverage with its own bunfig.toml, so the repository's
// `bun test --coverage` never measures it (scripts/** is excluded from coverage).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const fixture = join(root, "scripts", "fixtures", "coverage-gate");

function runCoverage(): { exitCode: number; output: string } {
  const result = Bun.spawnSync([process.execPath, "test", "--coverage", "./src/partial.check.ts"], {
    cwd: fixture,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: result.exitCode,
    output: result.stdout.toString() + result.stderr.toString(),
  };
}

test("a coverage run below 80% fails the gate", () => {
  const { exitCode, output } = runCoverage();
  // The fixture's own test passes, so the failure comes from the threshold, not from a test.
  expect(output).toContain("1 pass");
  expect(output).toContain("0 fail");
  expect(exitCode).not.toBe(0);
});

test("the fixture uses the same coverage threshold as the repository", () => {
  const threshold = "lines = 0.8, functions = 0.8, statements = 0.8";
  expect(readFileSync(join(root, "bunfig.toml"), "utf8")).toContain(
    `coverageThreshold = { ${threshold} }`,
  );
  expect(readFileSync(join(fixture, "bunfig.toml"), "utf8")).toContain(
    `coverageThreshold = { ${threshold} }`,
  );
});
