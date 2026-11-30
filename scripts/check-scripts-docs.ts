// Verifies ENG-61: every script in the root package.json is named in README.md or CONTRIBUTING.md.
// Usage: bun scripts/check-scripts-docs.ts [repoRoot]   (repoRoot defaults to this repository)
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const DOC_FILES = ["README.md", "CONTRIBUTING.md"] as const;

// A script counts as named when a doc shows it as a command, such as `bun run lint` or `bun start`.
// The lookahead stops `format` from matching `bun run format:check`.
export function isNamedIn(name: string, text: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\bbun (?:run )?${escaped}(?![\\w:.-])`).test(text);
}

export function undocumentedScripts(scripts: string[], docs: string[]): string[] {
  return scripts.filter((name) => !docs.some((text) => isNamedIn(name, text)));
}

function main(): number {
  const root = resolve(process.argv[2] ?? join(import.meta.dir, ".."));
  const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  const scripts = Object.keys(packageJson.scripts ?? {});
  const docs = DOC_FILES.map((file) => join(root, file))
    .filter((path) => existsSync(path))
    .map((path) => readFileSync(path, "utf8"));

  const missing = undocumentedScripts(scripts, docs);
  if (missing.length > 0) {
    console.error("These root package.json scripts are not named in README.md or CONTRIBUTING.md:");
    for (const name of missing) console.error(`  - ${name}`);
    return 1;
  }
  console.log(`check:scripts-docs: all ${scripts.length} root scripts are documented.`);
  return 0;
}

if (import.meta.main) process.exit(main());
