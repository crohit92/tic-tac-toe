// Verifies ENG-41 and ENG-51: shared/package.json must not list an application as a dependency.
// Run with `bun run check:package-deps`. Exits 1 and prints each offending entry when a rule fails.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { workspaceNames } from "./check-imports";

export interface PackageDepViolation {
  packageJson: string;
  dependency: string;
  section: string;
}

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

// Applications by their folder names and every workspace package name. The library may list none of them.
export function forbiddenNames(allWorkspaceNames: readonly string[]): Set<string> {
  return new Set(["server", "client", ...allWorkspaceNames]);
}

export function findPackageDepViolations(
  packageJsonPath: string,
  forbidden: ReadonlySet<string>,
  displayPath: string,
): PackageDepViolation[] {
  const json = JSON.parse(readFileSync(packageJsonPath, "utf8")) as Record<string, unknown>;
  const violations: PackageDepViolation[] = [];
  for (const section of DEPENDENCY_SECTIONS) {
    const deps = json[section];
    if (!deps || typeof deps !== "object") continue;
    for (const dependency of Object.keys(deps)) {
      if (forbidden.has(dependency)) {
        violations.push({ packageJson: displayPath, dependency, section });
      }
    }
  }
  return violations;
}

function main(): void {
  const root = resolve(import.meta.dir, "..");
  const sharedJson = join(root, "shared", "package.json");
  const violations = findPackageDepViolations(
    sharedJson,
    forbiddenNames(workspaceNames(root)),
    "shared/package.json",
  );
  if (violations.length === 0) {
    console.log("check:package-deps: shared/package.json lists no application (ENG-41, ENG-51).");
    return;
  }
  for (const v of violations) {
    console.error(
      `${v.packageJson}: ${v.section} lists "${v.dependency}", an application (ENG-41, ENG-51)`,
    );
  }
  process.exit(1);
}

if (import.meta.main) main();
