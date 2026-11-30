// Tests the script documentation rule (ENG-61) against fixtures.
// The fixtures live under scripts/fixtures, so the rest of the repository never scans them.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { isNamedIn } from "./check-scripts-docs";

const root = join(import.meta.dir, "..");
const checker = join(root, "scripts", "check-scripts-docs.ts");
const fixtures = join(root, "scripts", "fixtures", "scripts-docs");

function run(repoRoot: string): { exitCode: number; output: string } {
  const result = Bun.spawnSync(["bun", checker, repoRoot], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  return { exitCode: result.exitCode, output: result.stdout.toString() + result.stderr.toString() };
}

test("a script name inside a longer script name is not counted as named", () => {
  const text = "Run `bun run format:check` to verify formatting.";
  expect(isNamedIn("format", text)).toBe(false);
  expect(isNamedIn("format:check", text)).toBe(true);
});

test("a script is named only when it appears as a bun command", () => {
  expect(isNamedIn("start", "Serve the build with start only.")).toBe(false);
  expect(isNamedIn("start", "Serve the build with `bun start`.")).toBe(true);
  expect(isNamedIn("lint", "bun run lint")).toBe(true);
});

test("a root script missing from the docs fails the check and is named in the output", () => {
  const { exitCode, output } = run(join(fixtures, "missing"));
  expect(exitCode).not.toBe(0);
  expect(output).toContain("  - lint");
  expect(output).not.toContain("  - format");
});

test("a root script named in README.md passes the check", () => {
  const { exitCode, output } = run(join(fixtures, "documented"));
  expect(exitCode).toBe(0);
  expect(output).toContain("all 2 root scripts are documented");
});
