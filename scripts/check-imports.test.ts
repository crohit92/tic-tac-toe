// Tests the ENG-50 and ENG-51 import rules of `scripts/check-imports.ts` against fixtures.
// The fixtures live under scripts/fixtures, so `check:imports` never scans them.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { findImportViolations, specifierProblem } from "./check-imports";

const root = join(import.meta.dir, "..");
const fixtures = join(import.meta.dir, "fixtures", "imports");
const workspaceNames = [
  "@tic-tac-toe/shared",
  "@tic-tac-toe/server",
  "@tic-tac-toe/client",
  "@tic-tac-toe/e2e",
];
const declared = new Set(["zod"]);

function scan(name: string) {
  return findImportViolations({
    packageDir: join(fixtures, name),
    root,
    workspaceNames,
  });
}

test("relative imports and a declared third-party package pass", () => {
  expect(scan("good")).toEqual([]);
});

test("a path alias fails the relative-import rule", () => {
  const violations = scan("alias");
  expect(violations).toHaveLength(1);
  expect(violations[0]?.specifier).toBe("@/util");
  expect(violations[0]?.reason).toContain("ENG-50");
});

test("a type-only import of a workspace package by name fails the library rule", () => {
  const violations = scan("workspace");
  expect(violations).toHaveLength(1);
  expect(violations[0]?.specifier).toBe("@tic-tac-toe/server");
  expect(violations[0]?.reason).toContain("ENG-51");
});

test("a third-party package that shared/package.json does not declare fails", () => {
  const violations = scan("undeclared");
  expect(violations).toHaveLength(1);
  expect(violations[0]?.specifier).toBe("lodash");
});

test("specifier rules: built-ins, subpaths and aliases", () => {
  expect(specifierProblem("bun:test", declared, workspaceNames)).toBeNull();
  expect(specifierProblem("node:fs", declared, workspaceNames)).toBeNull();
  expect(specifierProblem("zod/v4", declared, workspaceNames)).toBeNull();
  expect(specifierProblem("@/x", declared, workspaceNames)).not.toBeNull();
  expect(specifierProblem("~/x", declared, workspaceNames)).not.toBeNull();
  expect(specifierProblem("@tic-tac-toe/client/x", declared, workspaceNames)).not.toBeNull();
});

test("the real shared/src passes check:imports", () => {
  const result = Bun.spawnSync([process.execPath, join(import.meta.dir, "check-imports.ts")], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(result.stderr.toString()).toBe("");
  expect(result.exitCode).toBe(0);
});
