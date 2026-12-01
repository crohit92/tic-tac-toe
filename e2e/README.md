# End-to-end tests

Playwright tests for the two-player acceptance criteria (ADR 0011, build spec section 14). Run them from the repository root with `bun run test:e2e`, which builds the app first.

## How the harness works

- `playwright.config.ts` starts two fresh `bun run start` processes per run, on fixed ports:
  - **two-players** project: port 3101, default inactivity limit (30 minutes).
  - **inactivity** project: port 3102, `ROOM_INACTIVITY_MS=5000` and a 250 ms sweep, so inactivity is checked in seconds (ENG-35).
- Servers are never reused (`reuseExistingServer: false`), so each run starts with empty in-memory state (ADR 0003).
- `tests/fixtures.ts` gives every test two separate browser contexts, one for each player (ENG-32). Each test creates its own room.
- Retries are off (ENG-34). Tests wait for visible text, never for fixed delays.
- Traces are kept on failure (`retain-on-failure`) and screenshots on failure (`only-on-failure`). They are written to `test-results/` and `playwright-report/`, which are git-ignored.
- Chromium runs on every pull request (ENG-33). Firefox and WebKit are not yet configured; they run before each release.

## Acceptance criteria covered

| Criterion                              | Test                                                                                                     | Status                                                                                                                                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-02 Joiner enters valid code         | `tests/two-players.spec.ts`: "the joiner enters the code, and both screens show the room and both names" | Passing.                                                                                                                                                                                  |
| AC-02 Both screens show the same board | `tests/two-players.spec.ts`: "a move made by one player appears on both screens"                         | Known bug (`test.fail`): game 1 never starts, so no move can be made.                                                                                                                     |
| AC-16 Both players idle, room deleted  | `tests/inactivity.spec.ts`                                                                               | Known bug (`test.fail`): the inactivity sweep never removes idle rooms. The closed screen's text says "30 minutes", which is fixed in the client and does not change with the test limit. |

A test marked `test.fail` passes while the bug exists. When the bug is fixed the test fails, and the `test.fail` line must be removed.

Still to do (ENG-31): AC-07, AC-09, AC-11, AC-12 and AC-17. Add each test under `tests/`, and list it here.
