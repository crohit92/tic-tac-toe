# ADR 0016: End-to-end: Playwright harness with controllable time

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `e2e`
- **Sources:** `01-requirements.md` section 9 (AC-01 to AC-12), QG-5, NFR-04, A11, A12, FR-24, FR-50, FR-54

## Context

The acceptance scenarios (section 9) need two real browsers in one room (AC-01 to AC-06, AC-11), a refresh (AC-06, AC-10), 30 minutes of empty room (AC-07), clocks that move (AC-08), and a blocked network (AC-09). QG-5 requires end-to-end tests that run fast, with external systems mocked and time controllable. Waiting 30 real minutes, or 5 seconds for each rematch, is not acceptable. The suite must test the built app as a black box (ADR 0002).

## Decision

### Harness

1. **Playwright Test** in the `e2e` workspace (`@ttt/e2e`). It imports only `@playwright/test` and its own helpers, never an app or library package (ADR 0002).
2. **System under test:** the production build (`apps/web/dist` and `apps/server/dist`), started by Playwright's `webServer` option as `bun apps/server/dist/main.js` with `TEST_CONTROLS=1`, `NODE_ENV=test` and a port from the environment (`E2E_PORT`, default `4173`). The build must exist before the suite runs. The order of build and e2e in CI is decided in PBI P02.
3. **Two players = two browser contexts.** A fixture `players` creates `alice` and `bob`, each a page in its own `BrowserContext`, so their `sessionStorage` and connections are separate. A test that uses one context for both players does not count as a two-player test.
4. **Each test creates its own room.** No test depends on another test's state.
5. **No fixed waits.** Tests use web-first assertions on roles and visible text (`getByRole`, `toHaveText`, the `aria-live` region). `page.waitForTimeout` is forbidden. Retries are off in CI, so a flaky test fails visibly.
6. **Traceability:** each test title starts with its scenario ID (for example `AC-06 refresh keeps seat, board, scores and clocks`). `e2e/README.md` lists every AC with its test file.

### Controllable time

| Side | Mechanism |
|---|---|
| **Server** | With `TEST_CONTROLS=1`, the server uses a `ManualClock` (ADR 0004): on the `default` server in `follow` mode (real time plus an offset), on the `server-time` server in `frozen` mode (`TEST_CLOCK=frozen`), where server time moves **only** when a test advances it. `POST /__test/clock/advance` with `{ "ms": number }` adds to the offset, then runs `roomService.tick()` at once (ADR 0013) and returns `{ now }`. `GET /__test/clock` returns `{ now }`. `GET /__test/rooms/:code` returns `{ exists: boolean, connectedSeats: number, emptySince: number \| null }`, never tokens or names, so a test can wait for the server to have seen an event before it moves time. The routes do not exist without `TEST_CONTROLS=1`, and the server refuses to start with test controls in production (ADR 0012). |
| **Browser** | Playwright's clock API (`page.clock.install()`, `page.clock.runFor(ms)`) controls `Date.now`, `setTimeout` and `setInterval` in the page. These are what the web app's real ports use (ADR 0004). It is used for the vs-Computer countdown and clocks, and for the display tick. |
| **Computer delay** | vs-Computer tests open the app with `?aiDelay=0` (A11, ADR 0015). |

**Server time is shared by every room on that server.** Advancing it by 30 minutes would expire other tests' rooms. So the suite has two Playwright projects:

- `default`: all tests not tagged `@server-time`. Runs fully parallel against the server on `E2E_PORT`.
- `server-time`: tests tagged `@server-time`. Runs with one worker against a **second** server instance on `E2E_SERVER_TIME_PORT` (default `4174`), started by a second `webServer` entry with `TEST_CLOCK=frozen`. Because that clock does not follow real time, every server-time value a test reads is exactly the sum of its advances. A slow CI runner changes nothing. The rate limiter's windows (ADR 0012) also use this clock, so they only slide when time is advanced. Each server-time test uses fresh connections and stays far below the limits.

**A test that needs server time to pass is tagged `@server-time`.** That covers every test that waits for something the server's ticker decides (ADR 0013), and every test that asserts on a server-owned time value, such as an online clock reading (FR-42, ADR 0010):

| Test | Advances server time by |
|---|---|
| AC-04, AC-05 and any other test that waits for the online next game (FR-15) | `REMATCH_COUNTDOWN_MS` (5000) after the result is shown, then asserts the new board and the alternated first mover |
| AC-07 | `ROOM_EMPTY_TTL_MS` (30 minutes) after both pages close |
| AC-08, online part | A set amount on each player's turn, before that player moves (recipe below) |

Tests in `default` must not depend on an online countdown ending. They may assert that the countdown is **shown** after a result, but not that the next game starts. Both servers use the production defaults for `REMATCH_COUNTDOWN_MS` and `ROOM_EMPTY_TTL_MS`. No test shortens them, for the reason given under the first rejected alternative.

### AC-08: clocks in both modes

AC-08 is tested in **both modes**, because both show A3 chess clocks (ADRs 0010, 0015). In both tests the page clock is installed before load and **paused**, so the display tick does not move the readings while the test asserts.

- **Online** (`@server-time`, frozen server clock): marks are random (D8), and tests cannot seed them. So the test first waits for both boards, then reads each page's own mark label and calls the page showing X `first` and the other `second`. Every step and assertion below is per role, never per name.
  1. With `first` to move, advance server time by 7000 ms. `first` moves. The advance sends no view, so it is the move that brings the new values to both browsers. Assert on both pages: `first` `00:07`, `second` `00:00`, Total `00:07`.
  2. On `second`'s turn, advance by 4000 ms. `second` moves. Assert `first` still `00:07` (their clock did not run on the other turn), `second` `00:04`, Total `00:11`.

  The server clock is frozen, so these readings are exact: no real time between a clock starting and a move is counted. The page clock is paused, so the browser shows exactly the server's values (ADR 0010: the offset is taken at receipt).
- **vs Computer** (`default`, `?aiDelay=0`): human plays X. `page.clock.runFor(7000)` on the human's turn, then the human moves, then `page.clock.runFor(1)` so the zero-delay computer move runs. Assert human `00:07`, computer `00:00`, Total `00:07`. A second human turn of `runFor(3000)` then shows human `00:10` and Total `00:10`.

Asserting that Total equals the sum is done on these fixed readings, so no tick can land between reading the panels and reading the total.

### Mocked externals and network conditions

- The app calls no external services, so there is nothing else to mock. The only outside dependency is the network itself.
- **Blocked network** (AC-09): `context.setOffline(true)` after the page has loaded, then a full vs-Computer game.
- **Refresh** (AC-06, AC-10): `page.reload()`. `sessionStorage` survives a reload.
- **Both tabs closed, then a reconnect attempt** (AC-07): read each page's `ttt.online` value with `page.evaluate`, close both pages, then `expect.poll` on `GET /__test/rooms/:code` until `emptySince` is not `null`. Only then advance server time by 30 minutes. Without that wait, the advance can reach the server before the disconnects, `tick()` sees connected seats, and nothing expires. After the advance, poll the same route until `exists` is `false`, then open a new page in the same context that restores the saved value through `context.addInitScript` before load. The app resumes, gets `ROOM_CLOSED`, and the test expects "This room has closed".

### Browsers and viewport

- The default run uses Chromium. Running Firefox and WebKit as well (A12) is a CI decision for PBI P02. The suite itself works in all three.
- AC-12 runs with a 360 × 740 viewport and drives the game with the keyboard only.

## Alternatives considered

- **Shortening `ROOM_EMPTY_TTL_MS` or `REMATCH_COUNTDOWN_MS` through environment variables:** still waits in real time, and every test on that server would get the short values. A short countdown would also race with tests that assert the countdown is visible.
- **Faking time only in the browser:** the expiry and the countdown are decided on the server, so browser time alone cannot test them.
- **One server and one worker for the whole suite:** simple, but it makes every test serial to protect a few time-travel tests.
- **Cypress:** two independent browser sessions in one test are much harder than with Playwright contexts.
- **Importing the server in-process from the tests:** faster to start, but it would no longer test the built artefact and would break the black-box rule.

## Consequences

- Every acceptance scenario that needs time runs in seconds (QG-5, NFR-04).
- The tests check what a user sees in two real browsers, including the most likely failure: two screens that disagree.
- **Negative:** the server carries test-only routes. They are off by default, refused in production, and covered by a test that checks they return 404 without `TEST_CONTROLS`.
- **Negative:** two server instances during e2e runs. They start in under a second each.
