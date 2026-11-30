// Verifies ENG-50 for the shared library: inside shared/src, imports are relative.
// Run with `bun run check:imports`. Exits 1 and prints each violation when a rule fails.
//
// Rules for every import specifier in shared/src (type-only imports included):
// - relative (`./`, `../`) is allowed;
// - `node:` and `bun:` built-ins are allowed;
// - a path alias (`@/`, `~/`, `#`, or a leading `/`) is rejected;
// - a workspace package imported by name (for example `@tic-tac-toe/server`) is rejected (ENG-51);
// - a third-party package is allowed only when shared/package.json declares it (for example `zod`).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";

export interface ImportViolation {
  file: string;
  specifier: string;
  reason: string;
}

export interface ImportCheckOptions {
  // Package directory whose `src/` folder is scanned, for example `<repo>/shared`.
  packageDir: string;
  // Repository root. Used to make reported paths relative.
  root: string;
  // Names of every workspace package, including the scanned one.
  workspaceNames: readonly string[];
}

const RELATIVE_PREFIXES = ["./", "../"];
const BUILT_IN_PREFIXES = ["node:", "bun:"];
const ALIAS_PREFIXES = ["@/", "~/", "#", "/"];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts"];

// `@scope/name/sub` -> `@scope/name`; `zod/v4` -> `zod`.
export function packageNameOf(specifier: string): string {
  const parts = specifier.split("/");
  if (specifier.startsWith("@")) return parts.slice(0, 2).join("/");
  return parts[0] ?? specifier;
}

export function declaredDependencies(packageJsonPath: string): Set<string> {
  const json = JSON.parse(readFileSync(packageJsonPath, "utf8")) as Record<string, unknown>;
  const names = new Set<string>();
  for (const key of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    const section = json[key];
    if (section && typeof section === "object") {
      for (const name of Object.keys(section)) names.add(name);
    }
  }
  return names;
}

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...sourceFiles(full));
    } else if (SOURCE_EXTENSIONS.some((ext) => entry.endsWith(ext))) {
      files.push(full);
    }
  }
  return files.sort();
}

// Returns the reason a specifier breaks ENG-50/ENG-51, or null when it is allowed.
export function specifierProblem(
  specifier: string,
  declared: ReadonlySet<string>,
  workspaceNames: readonly string[],
): string | null {
  if (
    RELATIVE_PREFIXES.some((p) => specifier.startsWith(p)) ||
    specifier === "." ||
    specifier === ".."
  ) {
    return null;
  }
  if (BUILT_IN_PREFIXES.some((p) => specifier.startsWith(p))) return null;
  if (ALIAS_PREFIXES.some((p) => specifier.startsWith(p))) {
    return "is a path alias; use a relative import (ENG-50)";
  }
  const name = packageNameOf(specifier);
  if (workspaceNames.some((w) => name === w)) {
    return "imports another workspace package by name; the library must not depend on applications (ENG-51)";
  }
  if (!declared.has(name)) {
    return "is not declared in shared/package.json; add it as a dependency or remove the import";
  }
  return null;
}

export function findImportViolations(options: ImportCheckOptions): ImportViolation[] {
  const declared = declaredDependencies(join(options.packageDir, "package.json"));
  const violations: ImportViolation[] = [];
  for (const file of sourceFiles(join(options.packageDir, "src"))) {
    const source = readFileSync(file, "utf8");
    // preProcessFile ignores comments and string contents, and reports type-only imports too.
    const { importedFiles } = ts.preProcessFile(source, true, true);
    for (const { fileName } of importedFiles) {
      const problem = specifierProblem(fileName, declared, options.workspaceNames);
      if (problem) {
        violations.push({
          file: relative(options.root, file),
          specifier: fileName,
          reason: problem,
        });
      }
    }
  }
  return violations;
}

// Reads the workspace package names listed in the root package.json.
export function workspaceNames(root: string): string[] {
  const rootJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    workspaces?: string[];
  };
  return (rootJson.workspaces ?? []).map((dir) => {
    const json = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")) as {
      name: string;
    };
    return json.name;
  });
}

function main(): void {
  const root = resolve(import.meta.dir, "..");
  const packageDir = join(root, "shared");
  const violations = findImportViolations({
    packageDir,
    root,
    workspaceNames: workspaceNames(root),
  });
  if (violations.length === 0) {
    console.log(
      "check:imports: shared/src uses relative imports and declared packages only (ENG-50).",
    );
    return;
  }
  for (const v of violations) {
    console.error(`${v.file}: "${v.specifier}" ${v.reason}`);
  }
  console.error(`check:imports: ${violations.length} violation(s) (ENG-50, ENG-51).`);
  process.exit(1);
}

if (import.meta.main) main();
