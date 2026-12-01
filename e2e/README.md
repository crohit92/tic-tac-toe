# End-to-end tests

Playwright tests for the two-player acceptance criteria (ADR 0011, build spec section 14). Run them from the repository root with `bun run test:e2e`, which builds the app first.

## How the harness works

- `playwright.config.ts` starts two fresh `bun run start` processes per run, on fixed ports:
  - **two-players** project: port 3101, default inactivity limit (30 minutes).
  - **inactivity** project: port 3102, `ROOM_INACTIVITY_MS=20000` and a 250 ms sweep. The limit is longer than the client's 15-second activity report (`client/src/lib/activity.ts`), so an active player is never timed out between reports.
- Servers are never reused (`reuseExistingServer: false`), so each run starts with empty in-memory state (ADR 0003).
- `tests/fixtures.ts` gives every test two separate browser contexts, one for each player (ENG-32). Each test creates its own room.
- `tests/game.ts` has the game helpers. They find the mover from the turn banner and wait until both screens show each move, so no check reads a stale screen.
- Retries are off (ENG-34). Tests wait for visible state, never for fixed delays.
- Traces are kept on failure (`retain-on-failure`) and screenshots on failure (`only-on-failure`). They are written to `test-results/` and `playwright-report/`, which are git-ignored.
- Chromium runs on every pull request (ENG-33).
- Firefox and WebKit run before each release with `bun run test:e2e:cross-browser` (ADR 0011 section 11.4). The script sets `E2E_CROSS_BROWSER=1`, which adds `two-players-firefox`, `inactivity-firefox`, `two-players-webkit` and `inactivity-webkit` projects (Desktop Firefox and Desktop Safari devices). The same 11 tests run on each engine, with the same two contexts per test and the same servers.

## Acceptance criteria covered

| Criterion                                       | Test                                                                                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| AC-02 Joiner enters valid code                  | `tests/two-players.spec.ts`: "the joiner enters the code, and both screens show the room and both names" |
| AC-02 Both screens show the same board          | `tests/two-players.spec.ts`: "a move made by one player appears on both screens"                         |
| AC-07 Three in a row                            | `tests/game-over.spec.ts`: "three in a row is announced on both screens, ..."                            |
| AC-09 Game ends, countdown, automatic next game | `tests/game-over.spec.ts`: "a 10-second countdown appears on both screens, ..."                          |
| AC-11 Player refreshes mid-game                 | `tests/refresh-and-disconnect.spec.ts`: "a refreshed player returns to the same seat, ..."               |
| AC-12 Player closes the browser mid-game        | `tests/refresh-and-disconnect.spec.ts`: "when a player closes the browser, ..."                          |
| AC-15 Both players disconnected, room deleted   | `tests/inactivity.spec.ts`: "when both players are disconnected, ..."                                    |
| AC-16 Both players idle, room deleted           | `tests/inactivity.spec.ts`: "a room with both players idle is closed on both screens, ..."               |
| AC-17 One player away, room stays open          | `tests/inactivity.spec.ts`: "the room stays open while one player is away, ..."                          |
| AC-18 Timers on screen                          | `tests/timers.spec.ts`                                                                                   |

AC-11 does not assert timers; it checks the seat, the board, the scores and the turn. The timers are checked under AC-18.

AC-18 timers: `tests/timers.spec.ts` checks each player's time and the total on both screens (the total matches the sum within one second), and that a disconnected player's time stops and resumes. The Room screen shows the times from the server view, advanced by the running clock once a second (`client/src/lib/time.ts`).

The inactivity tests wait for a closed room with a 30-second budget, because the shortened limit (20 seconds) is longer than the default expect timeout (10 seconds). A returning player whose room was removed is sent to Home, not to the "no longer available" notice: the server answers `SESSION_INVALID`, which build spec 8.6 does not map to a message.
