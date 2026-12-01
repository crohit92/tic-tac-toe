// Playwright harness for the two-player end-to-end suite (ADR 0011 section 11.2, ENG-30 to ENG-36).
// Playwright starts the built app itself (`bun start`) once per run, so every run begins with a
// fresh process and empty in-memory state (ADR 0003). Run `bun run build` first, or use the root
// script `bun run test:e2e`, which builds and then runs this suite.
import { defineConfig, devices } from "@playwright/test";

// The repository root, one level above this file. The app is started from there.
const REPO_ROOT = new URL("..", import.meta.url).pathname;

// Two servers run side by side, each on its own fixed port so the base URLs are known in advance.
// The main server keeps the product default inactivity limit. The inactivity server uses a short
// limit so AC-16 is checked in seconds, not 30 minutes (ENG-35).
const MAIN_PORT = 3101;
const INACTIVITY_PORT = 3102;
// Longer than the client's 15-second activity throttle (client/src/lib/activity.ts), so a player who
// keeps using the page is never timed out between two activity reports.
const INACTIVITY_LIMIT_MS = 20_000;

function serverEnv(port: number, roomInactivityMs: number, sweepIntervalMs: number) {
  // Every variable the server reads is set here, so an inherited shell value cannot change a run.
  return {
    PORT: String(port),
    CLIENT_ORIGIN: `http://localhost:${port}`,
    ROOM_INACTIVITY_MS: String(roomInactivityMs),
    SWEEP_INTERVAL_MS: String(sweepIntervalMs),
    NEXT_GAME_DELAY_MS: "10000",
    START_DELAY_MS: "3000",
    JOIN_RATE_LIMIT: "10",
  };
}

const serverCommand = "bun run start";

// The same two-player and inactivity projects, once per extra browser engine (A12, ENG-33).
function crossBrowserProjects() {
  const engines = [
    { label: "firefox", device: devices["Desktop Firefox"] },
    { label: "webkit", device: devices["Desktop Safari"] },
  ];
  return engines.flatMap(({ label, device }) => [
    {
      name: `two-players-${label}`,
      testIgnore: /inactivity\.spec\.ts$/,
      use: { ...device, baseURL: `http://localhost:${MAIN_PORT}` },
    },
    {
      name: `inactivity-${label}`,
      testMatch: /inactivity\.spec\.ts$/,
      use: { ...device, baseURL: `http://localhost:${INACTIVITY_PORT}` },
    },
  ]);
}

export default defineConfig({
  testDir: "./tests",
  // Every test creates its own room, so tests may run in parallel. CI runs one worker so a failure
  // is easier to read in the log.
  workers: process.env.CI ? 1 : undefined,
  fullyParallel: false,
  // Automatic retries are off everywhere, so a flaky test fails the run instead of being hidden (ENG-34).
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [["list"], ["html", { open: "never" }]],
  // Fail fast on any wait that does not resolve. Tests wait for visible state, never for fixed delays (ENG-34).
  expect: { timeout: 10_000 },
  timeout: 60_000,
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: serverCommand,
      cwd: REPO_ROOT,
      url: `http://localhost:${MAIN_PORT}/`,
      env: serverEnv(MAIN_PORT, 1_800_000, 10_000),
      reuseExistingServer: false,
      stdout: "ignore",
      stderr: "pipe",
      timeout: 30_000,
    },
    {
      command: serverCommand,
      cwd: REPO_ROOT,
      url: `http://localhost:${INACTIVITY_PORT}/`,
      env: serverEnv(INACTIVITY_PORT, INACTIVITY_LIMIT_MS, 250),
      reuseExistingServer: false,
      stdout: "ignore",
      stderr: "pipe",
      timeout: 30_000,
    },
  ],
  projects: [
    {
      name: "two-players",
      testIgnore: /inactivity\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${MAIN_PORT}` },
    },
    {
      name: "inactivity",
      testMatch: /inactivity\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${INACTIVITY_PORT}` },
    },
    // Firefox and WebKit run only in the release check (ENG-33, ADR 0011 section 11.4). They are added
    // when E2E_CROSS_BROWSER is set, so the pull request run stays on Chromium.
    ...(process.env.E2E_CROSS_BROWSER ? crossBrowserProjects() : []),
  ],
  outputDir: "test-results",
});
