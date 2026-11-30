// Tests the secret rule (ENG-52, ENG-54) against throwaway git repositories.
// The fake key is built at run time from pieces, so this file itself holds no secret-like text.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INSTALL_HINT, runSecretScan } from "./check-secrets";

const root = join(import.meta.dir, "..");
const FAKE_AWS_KEY = ["AKIA", "Q3V7XK2MZP4HTBRN"].join("");
const created: string[] = [];

function makeRepo(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "secret-scan-"));
  created.push(dir);
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(["git", "-c", "commit.gpgsign=false", ...args], {
      cwd: dir,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  };
  git("init", "-q");
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
  }
  git("add", ".");
  git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "fixture");
  return dir;
}

// Gitleaks config from the repository, so the rules under test are the real ones.
function scanRepo(dir: string, ignorePath?: string) {
  return runSecretScan({
    target: dir,
    repoRoot: root,
    ...(ignorePath === undefined ? {} : { ignorePath }),
  });
}

afterAll(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

describe("check:secrets (ENG-54)", () => {
  test("a committed fake AWS key fails the scan", () => {
    const repo = makeRepo({ "config.txt": `aws_key = ${FAKE_AWS_KEY}\n` });
    const { exitCode, output } = scanRepo(repo);
    expect(exitCode).not.toBe(0);
    expect(output).toContain("leaks found");
    // The secret itself must not be printed.
    expect(output).not.toContain(FAKE_AWS_KEY);
  });

  test("a repository without secrets passes", () => {
    const repo = makeRepo({ "notes.md": "No credentials here.\n" });
    expect(scanRepo(repo).exitCode).toBe(0);
  });

  test("a finding listed in the approved allow file does not fail the scan", () => {
    const repo = makeRepo({ "config.txt": `aws_key = ${FAKE_AWS_KEY}\n` });
    // Get the finding's fingerprint from a JSON report, then approve it in an allow file.
    const reportPath = join(repo, "report.json");
    const first = runSecretScan({
      target: repo,
      repoRoot: root,
      ignorePath: join(repo, "no-allow-file"),
      extraArgs: ["--report-format", "json", "--report-path", reportPath],
    });
    expect(first.exitCode).not.toBe(0);
    const findings = JSON.parse(readFileSync(reportPath, "utf8")) as Array<{ Fingerprint: string }>;
    expect(findings.length).toBeGreaterThan(0);

    const allowFile = join(repo, "approved.gitleaksignore");
    writeFileSync(
      allowFile,
      `# Test fixture: approved for this test only.\n${findings.map((f) => f.Fingerprint).join("\n")}\n`,
    );
    expect(scanRepo(repo, allowFile).exitCode).toBe(0);
  });

  test("a missing gitleaks install fails with the install instruction", () => {
    const repo = makeRepo({ "notes.md": "clean\n" });
    const result = runSecretScan({ target: repo, repoRoot: root, binary: null });
    expect(result.exitCode).not.toBe(0);
    expect(result.output).toBe(INSTALL_HINT);
  });

  test("the approved allow file in this repository exists and has no active entries", () => {
    const lines = readFileSync(join(root, ".gitleaksignore"), "utf8").split("\n");
    expect(lines.filter((line) => line.trim() !== "" && !line.startsWith("#"))).toEqual([]);
  });
});
