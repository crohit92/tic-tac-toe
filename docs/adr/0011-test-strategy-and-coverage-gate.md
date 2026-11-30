# ADR 0011: Test strategy, Playwright end-to-end tests and the 80% coverage gate

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Product owner (NFR-10 and the standards requirement for unit tests, coverage of at least 80% and end-to-end tests), build team
- **Source:** `01-requirements.md` NFR-10 and section 8; `02-build-spec-for-ai-agent.md` sections 2, 11, 12 and 14; `04-engineering-standards.md` sections 4 to 6

## Context

The highest-risk failures are rule errors (a missed win line, a timer that runs while a player is away, a room that is not removed after 30 minutes) and disagreement between two real browsers (one screen shows a move the other does not; a refresh loses a seat). The product owner requires unit tests, code coverage of at least 80%, and end-to-end tests. The build spec names Playwright for the two-player tests.

## Decision

### 11.1 Test layers

| Layer       | Scope                                                                                                                             | Tool                               | Location                             | Run                                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------ | ------------------------------------------- |
| Unit        | `shared/`, `server/src/game`, `server/src/room`, `server/src/socket` (validation, rate limiting)                                  | `bun test`                         | next to the source file, `*.test.ts` | every change                                |
| Integration | the protocol in build spec section 6.2, using a real Socket.IO server and two socket clients                                      | `bun test` with `socket.io-client` | `server/test/integration/`           | every change                                |
| Component   | presentational components with fixed props, and pages with a stubbed `lib/socket.ts`                                              | Vitest and React Testing Library   | next to the component, `*.test.tsx`  | every change                                |
| End-to-end  | two browser contexts against the built app, for the acceptance criteria that need two players, a refresh, a disconnect or a timer | Playwright                         | `e2e/`                               | every pull request, and before each release |

### 11.2 Rules

1. Unit and integration tests use fake implementations of the injected dependencies (ADR 0007). Time is moved forward with a fake clock, so the 30-minute rule and the 10-second restart are tested without waiting.
2. Every acceptance criterion in `01-requirements.md` section 8 has at least one automated test. Criteria AC-02, AC-07, AC-09, AC-11, AC-12 and AC-17 have Playwright tests (build spec section 14). The mapping of every criterion to its test is kept in `e2e/README.md` and in each test's title.
3. Each Playwright test creates two browser contexts, one per player, so each player's storage and connection are separate. A test that uses one context for both players does not count.
4. Each Playwright test creates its own room. The server starts fresh for each run, because state is in memory (ADR 0003).
5. The e2e server is started with a shortened `ROOM_INACTIVITY_MS` for the inactivity criteria (AC-15, AC-16). These criteria are not waited out in real time.
6. Tests wait for visible state (banner text, `aria-live` content), never for fixed delays. Automatic retries are off in CI, so flaky tests are visible and must be fixed or quarantined within the same sprint.
7. A bug fix includes a test that fails before the fix (ENG-14).

### 11.3 Coverage gate

- Minimum **80%** for lines, branches, functions and statements (ENG-20).
- Coverage is measured for `shared/` and `server/` with `bun test --coverage`, and for `client/` with Vitest coverage.
- Thresholds are set in the test runner configuration, so `test:coverage` fails below 80% on its own. CI does not lower the value.
- Generated files, configuration and test files are excluded from the measurement (ENG-22).
- Stronger target, not a replacement: 100% branch coverage for `server/src/game` (ENG-24).

### 11.4 Browsers

- Chromium is run on every pull request.
- Firefox and WebKit are run before each release, to cover the browser list in requirements A12.

## Consequences

- The rules, timers and inactivity logic are covered by fast tests that run in seconds.
- Two-context Playwright tests check the failure the product is most at risk of: two screens that disagree.
- The coverage gate is enforced by the tools, so it cannot be waved through in review.
- **Negative:** Playwright tests are slower and need browsers installed. They run on pull requests, not on every save.
- **Negative:** coverage of 80% can be met with weak tests. Reviewers must check that tests assert behaviour, not only that lines run.

## Alternatives considered

- **Cypress:** capable, but two independent sessions are less direct than Playwright's separate contexts.
- **Jest alongside `bun test`:** a second runner for no gain.
- **Manual testing only:** cannot repeat two-browser scenarios reliably.
- **A lower coverage target:** rejected by the product owner's requirement of at least 80%.
