# Tic-Tac-Toe Online: Engineering Standards and CI Quality Gates

| Field   | Value                                                                                                             |
| ------- | ----------------------------------------------------------------------------------------------------------------- |
| Version | 1.0                                                                                                               |
| Date    | 2026-11-27                                                                                                        |
| Status  | Mandatory for the build agent and all contributors                                                                |
| Related | `01-requirements.md`, `02-build-spec-for-ai-agent.md`, `03-module-architecture.md`, ADRs in `adr/` (0009 to 0012) |

This document sets the quality requirements for the repository. Each requirement has an ID (ENG-xx) so that CI, pull requests and reviews can refer to it. A requirement marked **Must** blocks merge when it fails.

---

## 1. Scope

- Applies to every package in the repository: `shared/` (library), `server/` (application), `client/` (application), and `e2e/` (test suite).
- Applies to all code, configuration and scripts in the repository.

---

## 2. Repository terms used here

| Term        | Meaning in this repo                                                                                            |
| ----------- | --------------------------------------------------------------------------------------------------------------- |
| Library     | `shared/`. Contains the wire contract: types, zod schemas, error codes, event names. Used by both applications. |
| Application | `server/` and `client/`. Deployable. May depend on the library.                                                 |
| Test suite  | `e2e/`. Playwright tests. Depends on running applications, not on their source.                                 |

---

## 3. Linting, formatting and static checks

| ID     | Priority | Requirement                                                                                                                                                                      |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-01 | Must     | ESLint is configured for all TypeScript and TSX files, with `typescript-eslint` (type-aware rules on), `eslint-plugin-react-hooks`, and `eslint-plugin-jsx-a11y` for the client. |
| ENG-02 | Must     | Prettier is the only formatter. Formatting rules are stored in a config file at the repository root. No formatting rule is set in editor settings alone.                         |
| ENG-03 | Must     | TypeScript `strict: true` in every package. `noUncheckedIndexedAccess` is on. `any` is not allowed except in a line with a comment explaining why (enforced by an ESLint rule).  |
| ENG-04 | Must     | Lint, format check and type check each run as a separate script (section 9) and all three run in CI.                                                                             |
| ENG-05 | Must     | Lint warnings are errors in CI. No `eslint-disable` without a rule name and a reason in the same comment.                                                                        |
| ENG-06 | Must     | Zero lint errors and zero format differences on the default branch.                                                                                                              |
| ENG-07 | Should   | Editor configuration (`.editorconfig`) matches Prettier's line endings and indentation so that formatting is consistent for all contributors.                                    |

---

## 4. Unit tests, component tests and integration tests

| ID     | Priority | Requirement                                                                                                                              |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-10 | Must     | Every module in `server/src/game`, `server/src/room`, `server/src/socket` (validation and rate limiting), and `shared/` has unit tests.  |
| ENG-11 | Must     | Every client component in `client/src/components` has a component test with React Testing Library.                                       |
| ENG-12 | Must     | Integration tests run a real Socket.IO server with two socket clients for each protocol event in build spec section 6.2.                 |
| ENG-13 | Must     | Tests are deterministic. Time and randomness are injected (ADR 0007). A test that depends on real time or real randomness must be fixed. |
| ENG-14 | Must     | A bug fix includes a test that fails before the fix and passes after it.                                                                 |
| ENG-15 | Must     | Tests do not share state. Each test creates its own room.                                                                                |

---

## 5. Code coverage

| ID     | Priority | Requirement                                                                                                                                                                   |
| ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-20 | Must     | Code coverage is at least **80%** for lines, branches, functions and statements, measured across `shared/` and `server/` (Bun test coverage) and `client/` (Vitest coverage). |
| ENG-21 | Must     | Coverage thresholds are set in the test runner configuration, so `bun run test:coverage` fails below 80%. A lower threshold in CI is not allowed.                             |
| ENG-22 | Must     | Coverage is measured on the code under test, not on generated files, configuration files or test files.                                                                       |
| ENG-23 | Must     | Coverage reports are published as a pipeline artifact on every pull request.                                                                                                  |
| ENG-24 | Should   | Coverage for `server/src/game` is 100% for branches, because it is the rule set most likely to hide a defect. This is a stronger target that does not replace ENG-20.         |

---

## 6. End-to-end tests

| ID     | Priority | Requirement                                                                                                                                                                                                                                                                                 |
| ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-30 | Must     | Playwright end-to-end tests live in `e2e/` and run against the built application served by `bun start`.                                                                                                                                                                                     |
| ENG-31 | Must     | Every acceptance criterion in `01-requirements.md` section 8 that needs two players, a refresh, a disconnect, or a timer is covered by a Playwright test. The mapping is listed in `e2e/README.md`. Criteria AC-02, AC-07, AC-09, AC-11, AC-12, AC-17 are required (build spec section 14). |
| ENG-32 | Must     | Each e2e test uses two independent browser contexts for the two players.                                                                                                                                                                                                                    |
| ENG-33 | Must     | The e2e suite runs in CI on every pull request. It runs on Chromium at least. Firefox and WebKit run before each release (requirements A12).                                                                                                                                                |
| ENG-34 | Must     | Tests wait for visible state, not fixed sleeps. Automatic retries are off in CI so flakiness is seen, not hidden.                                                                                                                                                                           |
| ENG-35 | Must     | Inactivity criteria AC-15 and AC-16 use a shortened `ROOM_INACTIVITY_MS` in the e2e server configuration. They are not waited out in real time.                                                                                                                                             |
| ENG-36 | Should   | Playwright traces and screenshots are kept for failed tests and published as pipeline artifacts.                                                                                                                                                                                            |

---

## 7. Module boundary rules

These rules come from the module architecture (`03-module-architecture.md`, sections 3 and 7). This section makes them testable.

| ID     | Priority | Requirement                                                                                                                                                                                                                                           |
| ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-40 | Must     | `shared/` must not import from `server/` or `client/`, directly or through any chain of imports.                                                                                                                                                      |
| ENG-41 | Must     | `shared/` must not list `server` or `client` in its `package.json` dependencies.                                                                                                                                                                      |
| ENG-42 | Must     | `client/` may import from `shared/` only, not from `server/`.                                                                                                                                                                                         |
| ENG-43 | Must     | `server/` may import from `shared/` only, not from `client/`.                                                                                                                                                                                         |
| ENG-44 | Must     | `server/src/game/` may import from `shared/` only.                                                                                                                                                                                                    |
| ENG-45 | Must     | No circular dependencies exist in any package. This is checked across the whole repository, not per package.                                                                                                                                          |
| ENG-46 | Must     | Socket handlers do not import the room store. Only the room service does (`03-module-architecture.md` section 3).                                                                                                                                     |
| ENG-47 | Must     | Components in `client/src/components` do not import `lib/socket.ts` or `state/roomStore.ts`.                                                                                                                                                          |
| ENG-48 | Must     | `Date.now`, `Math.random`, `setTimeout`, `setInterval` and `process.env` are not used in `server/src/game`, `server/src/room/roomService.ts` or `server/src/room/timers.ts`. Exceptions are only in `server/src/index.ts` and `server/src/config.ts`. |

---

## 8. Import and secrets rules

| ID     | Priority | Requirement                                                                                                                                                                                                                                                                                                      |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-50 | Must     | **Library imports are relative.** Inside `shared/src`, every import of a file in the same package uses a relative path (`./` or `../`). Path aliases such as `@/` and imports by package name from inside the same package are not allowed. Imports of third-party npm packages (for example `zod`) are allowed. |
| ENG-51 | Must     | The library does not depend on the application. `shared/` never imports from `server/` or `client/` (see ENG-40).                                                                                                                                                                                                |
| ENG-52 | Must     | No secrets are committed. A secret is an API key, password, private key, access token, connection string with credentials, or a session token generated outside a test.                                                                                                                                          |
| ENG-53 | Must     | Secrets are read from environment variables only (`server/src/config.ts`). A `.env` file is listed in `.gitignore`, and `.env.example` documents variable names with placeholder values only.                                                                                                                    |
| ENG-54 | Must     | Secret scanning runs on every pull request. It uses `gitleaks` with the repository configuration, and the build fails on any finding not listed in an allow file that a reviewer has approved.                                                                                                                   |
| ENG-55 | Must     | Session tokens and display names are never logged (build spec section 9).                                                                                                                                                                                                                                        |
| ENG-56 | Should   | A pre-commit hook runs the secret scan and the format check locally.                                                                                                                                                                                                                                             |

Interpretation note for ENG-50: the rule is stated for the library project, because that is the package other code depends on. The same rule is recommended for applications, but is not required there. A change to apply it to applications needs a new ADR.

---

## 9. Required package.json scripts

Every script below must exist in the root `package.json`, must run after `bun install` with no manual setup beyond the tools listed in CONTRIBUTING.md, and must be documented in `README.md` or `CONTRIBUTING.md` (ENG-61).

| Script                       | What it does                                                                                                                               | Requirement                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| `bun run format`             | Writes Prettier formatting to all files                                                                                                    | ENG-02                           |
| `bun run format:check`       | Fails if any file is not formatted                                                                                                         | ENG-02, ENG-06                   |
| `bun run lint`               | Runs ESLint with warnings as errors                                                                                                        | ENG-01, ENG-05                   |
| `bun run typecheck`          | Runs `tsc --noEmit` in every package                                                                                                       | ENG-03                           |
| `bun run check:imports`      | Verifies ENG-50 (relative imports in `shared/`)                                                                                            | ENG-50                           |
| `bun run check:deps`         | Runs dependency-cruiser for boundaries (ENG-40 to ENG-44, ENG-46 to ENG-48) and cycles (ENG-45)                                            | ENG-40 to ENG-48                 |
| `bun run check:package-deps` | Verifies ENG-41 and ENG-51 from each `package.json`                                                                                        | ENG-41, ENG-51                   |
| `bun run check:secrets`      | Runs gitleaks against the repository and fails on findings                                                                                 | ENG-52, ENG-54                   |
| `bun run check:scripts-docs` | Verifies every script in root `package.json` is listed in `README.md` or `CONTRIBUTING.md`                                                 | ENG-61                           |
| `bun run check`              | Runs all static checks in order: format, lint, typecheck, check:imports, check:deps, check:package-deps, check:secrets, check:scripts-docs | ENG-04, ENG-40 to ENG-54, ENG-61 |
| `bun run test`               | Runs unit and integration tests for `shared` and `server` (`bun test`) and component tests for `client` (Vitest)                           | ENG-10 to ENG-15                 |
| `bun run test:coverage`      | Runs the tests with coverage and fails below 80%                                                                                           | ENG-20, ENG-21                   |
| `bun run test:e2e`           | Runs the Playwright suite against a freshly started server                                                                                 | ENG-30 to ENG-35                 |
| `bun run build`              | Builds the client to `client/dist` and the server to `server/dist`                                                                         | Build spec section 11            |
| `bun start`                  | Serves the built app on one port                                                                                                           | Build spec section 11            |
| `bun run dev`                | Starts server (watch) and client (Vite) for development                                                                                    | Build spec section 11            |
| `bun run ci`                 | The full pipeline locally: `check`, `test:coverage`, `build`, `test:e2e`                                                                   | ENG-60                           |

Rules for scripts:

- A script that fails must exit with a non-zero code. No script may print a failure and exit 0.
- Scripts that need a tool (for example gitleaks) print the install instruction if the tool is missing and exit non-zero.
- Scripts must not require environment secrets. A script that needs one fails with a clear message.

---

## 10. Continuous integration

| ID     | Priority | Requirement                                                                                                                                                            |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-60 | Must     | CI runs on Azure Pipelines for the `TicTacToe` repository (Azure DevOps project `TicTacToe`). The pipeline definition is `azure-pipelines.yml` at the repository root. |
| ENG-61 | Must     | Every script in the root `package.json` is documented in `README.md` or `CONTRIBUTING.md`, with its purpose. `check:scripts-docs` enforces this.                       |
| ENG-62 | Must     | CI runs on every pull request and on every push to the default branch.                                                                                                 |
| ENG-63 | Must     | CI stages run in this order, and a failure stops the pipeline: install, `check`, `test:coverage`, `build`, `test:e2e`.                                                 |
| ENG-64 | Must     | Branch protection requires the CI pipeline to pass before merge. Configured in Azure DevOps, documented in `CONTRIBUTING.md`.                                          |
| ENG-65 | Must     | The pipeline uses the Bun version pinned in the repository (`.bun-version` or `package.json` `packageManager`). The install step uses `bun install --frozen-lockfile`. |
| ENG-66 | Must     | Test results, coverage reports and Playwright reports are published as pipeline artifacts.                                                                             |
| ENG-67 | Must     | Secrets for CI (if any) are stored in Azure DevOps variable groups marked secret. None are in the YAML file.                                                           |
| ENG-68 | Should   | The pipeline caches the Bun install and Playwright browsers to keep run time reasonable.                                                                               |

---

## 11. Documentation of quality rules

| ID     | Priority | Requirement                                                                                                                                                             |
| ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-70 | Must     | `CONTRIBUTING.md` describes: how to set up locally, the branch and pull request flow, the list of scripts (ENG-61), what CI checks (section 10), and how to add an ADR. |
| ENG-71 | Must     | `README.md` describes how to run, test and deploy the app (build spec section 14). It links to `CONTRIBUTING.md` and `docs/`.                                           |
| ENG-72 | Must     | Each ADR in `docs/adr/` is kept up to date when the decision it records changes. A superseded ADR is marked, not deleted.                                               |

---

## 12. Acceptance for this standard

The standard is met when all of these are true:

1. `bun run ci` passes on a clean clone after `bun install --frozen-lockfile`.
2. `azure-pipelines.yml` runs the same stages in the same order (ENG-63).
3. A deliberate violation of each rule fails the matching check:
   - a `shared/` file imports from `server/` (ENG-40, ENG-51),
   - a `shared/` file imports with a path alias (ENG-50),
   - two modules import each other (ENG-45),
   - a `package.json` script is not documented (ENG-61),
   - a fake secret is added to a file (ENG-52, ENG-54),
   - coverage drops below 80% (ENG-20).
4. Each check above is reproduced in a test fixture so that a change to the check itself is tested.
