// Tests the ENG-41 and ENG-51 rule of `scripts/check-package-deps.ts` against fixtures.
// The fixtures live under scripts/fixtures, so `check:package-deps` never scans them.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { findPackageDepViolations, forbiddenNames } from "./check-package-deps";

const root = join(import.meta.dir, "..");
const fixtures = join(import.meta.dir, "fixtures", "package-deps");
const workspaceNames = [
  "@tic-tac-toe/shared",
  "@tic-tac-toe/server",
  "@tic-tac-toe/client",
  "@tic-tac-toe/e2e",
];
const forbidden = forbiddenNames(workspaceNames);

test("a package that lists only third-party packages passes", () => {
  expect(
    findPackageDepViolations(
      join(fixtures, "good", "package.json"),
      forbidden,
      "good/package.json",
    ),
  ).toEqual([]);
});

test("a package that lists server fails", () => {
  const violations = findPackageDepViolations(
    join(fixtures, "app-listed", "package.json"),
    forbidden,
    "app-listed/package.json",
  );
  expect(violations).toEqual([
    { packageJson: "app-listed/package.json", dependency: "server", section: "dependencies" },
  ]);
});

test("a package that lists client as a workspace package fails", () => {
  const violations = findPackageDepViolations(
    join(fixtures, "client-listed", "package.json"),
    forbidden,
    "client-listed/package.json",
  );
  expect(violations).toEqual([
    {
      packageJson: "client-listed/package.json",
      dependency: "@tic-tac-toe/client",
      section: "devDependencies",
    },
  ]);
});

test("the real shared/package.json passes check:package-deps", () => {
  const violations = findPackageDepViolations(
    join(root, "shared", "package.json"),
    forbidden,
    "shared/package.json",
  );
  expect(violations).toEqual([]);
});
