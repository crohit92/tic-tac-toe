// Secret scan (ENG-52, ENG-54, ADR 0012): runs gitleaks over a git repository and fails on any
// finding that is not listed in the approved allow file `.gitleaksignore`.
// Usage: `bun run check:secrets` (scans this repository), or `bun scripts/check-secrets.ts <path>`.
// Scope: the commits of the repository (`gitleaks git`), so a secret that was ever committed is found.
import { join, resolve } from "node:path";

export const INSTALL_HINT =
  "gitleaks is not installed, so the secret scan cannot run. " +
  "Install it with `brew install gitleaks` (or see https://github.com/gitleaks/gitleaks#installing), then run this check again.";

export interface SecretScanOptions {
  // Repository to scan. Defaults to the repository root.
  target?: string;
  // Folder that holds `.gitleaks.toml` and `.gitleaksignore`. Defaults to the repository root.
  repoRoot?: string;
  // Path of the allow file. Defaults to `.gitleaksignore` in `repoRoot`.
  ignorePath?: string;
  // gitleaks binary. Pass null to simulate a missing install. Defaults to the one on PATH.
  binary?: string | null;
  // Extra gitleaks arguments, used by tests to produce a JSON report.
  extraArgs?: string[];
}

export interface SecretScanResult {
  exitCode: number;
  output: string;
}

const ROOT = join(import.meta.dir, "..");

export function secretScanArgs(options: {
  target: string;
  config: string;
  ignorePath: string;
}): string[] {
  return [
    "git",
    options.target,
    "--config",
    options.config,
    "--gitleaks-ignore-path",
    options.ignorePath,
    "--redact",
    "--exit-code",
    "1",
    "--no-banner",
    "--log-level",
    "warn",
  ];
}

// Returns a non-zero exit code when gitleaks finds a secret, when it fails, or when it is missing.
export function runSecretScan(options: SecretScanOptions = {}): SecretScanResult {
  const repoRoot = options.repoRoot ?? ROOT;
  const binary = options.binary !== undefined ? options.binary : Bun.which("gitleaks");
  if (binary === null || binary === "") {
    return { exitCode: 1, output: INSTALL_HINT };
  }

  const args = secretScanArgs({
    target: resolve(options.target ?? repoRoot),
    config: join(repoRoot, ".gitleaks.toml"),
    ignorePath: options.ignorePath ?? join(repoRoot, ".gitleaksignore"),
  });
  const result = Bun.spawnSync([binary, ...args, ...(options.extraArgs ?? [])], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: result.exitCode ?? 1,
    output: result.stdout.toString() + result.stderr.toString(),
  };
}

if (import.meta.main) {
  const { exitCode, output } = runSecretScan({ target: process.argv[2] });
  if (output.trim() !== "") console.log(output.trimEnd());
  if (exitCode === 0) {
    console.log("check:secrets passed: no secrets found outside the approved allow file.");
  } else {
    console.error(
      "check:secrets failed. Remove the secret, or get a reviewer to approve an entry in .gitleaksignore.",
    );
  }
  process.exit(exitCode);
}
