# Contributing

This guide covers how to set up the project, how work moves from a branch to `main`, what every root script does, what CI checks, and how to record a decision. The product and engineering rules are in [`docs/`](docs/), and [`README.md`](README.md) covers running, testing and deploying.

## Setup

1. Install [Bun](https://bun.sh) 1.4.5, the version pinned by `packageManager` in `package.json`.
2. Clone the repository and run `bun install` at the root. Use `bun install --frozen-lockfile` when you want the install to match `bun.lock` exactly, as CI does.
3. Run `bun run check:scripts-docs` to confirm the setup works. It needs no environment variables or secrets.

Do not commit `.env` files or dependency folders such as `node_modules/`. `.gitignore` already excludes them.

## Branch and pull request flow

1. Branch from `main`. Name the branch `feature/wi-<number>-<short-description>` so it matches the Azure Boards work item, for example `feature/wi-76-script-documentation-check-and-contribut`.
2. Keep each branch to one work item. Commit in small steps, and put the work item number in the commit message, for example `Add script docs check (#76)`.
3. Run the checks in the [scripts](#scripts) list that match your change before you push. Run `bun run format` to fix formatting.
4. Open a pull request into `main`. Describe what changed and why, and link the work item.
5. CI must pass before the pull request can merge (see [CI](#ci)). Branch protection enforces this in Azure DevOps.
6. Get a review, then merge.

Do not push directly to `main`.

## Scripts

Every script in the root `package.json` must be named here or in `README.md`. `bun run check:scripts-docs` fails if one is not (ENG-61).

| Script                       | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run format`             | Writes Prettier formatting to all files.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `bun run format:check`       | Fails if any file is not formatted. Does not change files.                                                                                                                                                                                                                                                                                                                                                                                            |
| `bun run lint`               | Runs ESLint on the whole repository. Warnings count as errors.                                                                                                                                                                                                                                                                                                                                                                                        |
| `bun run typecheck`          | Runs `tsc --noEmit` in every workspace package.                                                                                                                                                                                                                                                                                                                                                                                                       |
| `bun run check:deps`         | Runs the unit tests for the cycle rule, then dependency-cruiser on `shared`, `server` and `client`, then ESLint on the server's game and room rules. Fails on any boundary or cycle violation (ENG-40 to ENG-48).                                                                                                                                                                                                                                     |
| `bun run check:scripts-docs` | Fails if a root `package.json` script is not named in `README.md` or `CONTRIBUTING.md` (ENG-61).                                                                                                                                                                                                                                                                                                                                                      |
| `bun run check:imports`      | Fails if an import in `shared/src` is not relative (ENG-50).                                                                                                                                                                                                                                                                                                                                                                                          |
| `bun run check:package-deps` | Fails if `shared/package.json` lists an application as a dependency (ENG-41, ENG-51).                                                                                                                                                                                                                                                                                                                                                                 |
| `bun run check:secrets`      | Runs gitleaks over the repository's commits and fails on any finding not listed in `.gitleaksignore`. Needs `gitleaks` installed (`brew install gitleaks`) (ENG-52, ENG-54).                                                                                                                                                                                                                                                                          |
| `bun run test:coverage`      | Runs the unit, integration and component tests with coverage, and fails below 80%. `shared` and `server` use `bun test --coverage` (lines, functions and statements; Bun cannot measure branches). `client` uses Vitest coverage (lines, branches, functions and statements). Test files, test helpers, `scripts/` and `e2e/` are not measured. Reports go to `coverage/` in each package and are published as pipeline artifacts (ENG-20 to ENG-23). |
| `bun run test:e2e`           | Builds the app, then runs the Playwright suite in `e2e/`. Starts two fresh servers per run (default and short inactivity limit), two browser contexts per test. Traces and screenshots are kept for failures in `e2e/test-results/` and `e2e/playwright-report/` (ENG-30 to ENG-36). Needs Chromium once: `bunx playwright install chromium`.                                                                                                         |
| `bun run build`              | Builds the client to `client/dist` (Vite) and the server to `server/dist` (Bun bundle). Run it before `bun start` (build spec section 11).                                                                                                                                                                                                                                                                                                            |
| `bun start`                  | Runs the built server, which serves the client and Socket.IO on one port. Needs `bun run build` first; no database, Redis or Docker.                                                                                                                                                                                                                                                                                                                  |

These scripts are part of the planned target set in [`docs/04-engineering-standards.md`](docs/04-engineering-standards.md) section 9 but are not yet in `package.json`: `check`, `test`, `dev` and `ci`. Each one is documented here when it is added.

## CI

CI runs on Azure Pipelines for the `TicTacToe` project. It runs on every pull request and on every push to `main` (ENG-60, ENG-62). The pipeline is defined in `azure-pipelines.yml` at the repository root. It currently runs the install and the coverage gate, and publishes the coverage reports. The check, build and end-to-end stages are not in the pipeline yet.

The stages run in this order, and a failure stops the pipeline (ENG-63):

1. **Install:** `bun install --frozen-lockfile`, with the Bun version from `package.json` (ENG-65).
2. **Check:** the static checks: format, lint, typecheck, import rules, dependency rules, package dependency rules, secret scanning and script documentation (ENG-04, ENG-40 to ENG-54, ENG-61).
3. **Test with coverage:** unit, component and integration tests, failing below 80% coverage (ENG-20, ENG-21).
4. **Build:** the client and server bundles.
5. **End-to-end tests:** the Playwright suite against a freshly started server.

Test results, coverage reports and Playwright reports are published as pipeline artifacts (ENG-66). Branch protection requires this pipeline to pass before merge (ENG-64). Secrets for CI, if any, go in Azure DevOps variable groups marked secret, never in the YAML (ENG-67).

## Adding an ADR

Architecture decisions are recorded in [`docs/adr/`](docs/adr/). To add one:

1. Read [`docs/adr/README.md`](docs/adr/README.md) and copy the format of an existing record.
2. Name the file with the next free four-digit number, for example `0013-short-title.md`.
3. Set the status to `Proposed` until the decision is agreed, then `Accepted`.
4. If your record replaces an older one, mark the old record `Superseded by ADR-XXXX` and keep it. Do not delete it (ENG-72).
5. Add the new record to the index table in `docs/adr/README.md`.
