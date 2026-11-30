# ADR 0012: CI quality gates and repository validation scripts

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Product owner (requirements for CI checks, script documentation and secrets), build team
- **Source:** `04-engineering-standards.md` sections 8 to 11 (ENG-50 to ENG-68)

## Context

The product owner requires CI checks and validation scripts for: linting, formatting, unit tests, coverage of at least 80%, end-to-end tests, relative imports in the library, no dependency from the library on the application, no circular dependencies, every `package.json` script documented in `README.md` or `CONTRIBUTING.md`, and no secrets in code. Each check has to run on a developer's machine and in CI, and a failure must stop the pipeline.

The repository is hosted in Azure DevOps (project `TicTacToe`), so the pipeline runs on Azure Pipelines.

## Decision

### 12.1 Scripts

Every check is a root `package.json` script, so a developer runs the same command as CI. The full list and what each script does is in `04-engineering-standards.md` section 9. The key ones are:

- `bun run check`: all static checks (format, lint, typecheck, imports, dependency boundaries and cycles, package dependencies, secrets, script documentation).
- `bun run test:coverage`: tests with the 80% gate.
- `bun run test:e2e`: Playwright suite.
- `bun run ci`: the same stages in CI order, for a local run before a push.

### 12.2 What each validation checks

| Requirement                            | Check                                                                                                                                           | Script                             |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Relative imports in the library        | Scan `shared/src` for non-relative imports that are not npm packages; reject path aliases                                                       | `check:imports`                    |
| Library does not depend on application | dependency-cruiser rule: nothing in `shared/` imports `server/` or `client/` (directly or indirectly); `shared/package.json` does not list them | `check:deps`, `check:package-deps` |
| No circular dependencies               | dependency-cruiser cycle rule across the whole repository                                                                                       | `check:deps`                       |
| Module boundaries                      | rules from `03-module-architecture.md` section 3                                                                                                | `check:deps`                       |
| All scripts documented                 | Parse the root `package.json` scripts; fail if any name is missing from `README.md` or `CONTRIBUTING.md`                                        | `check:scripts-docs`               |
| No secrets in code                     | `gitleaks` against the repository, with an allow file that a reviewer approves                                                                  | `check:secrets`                    |
| Coverage at least 80%                  | Test runner thresholds                                                                                                                          | `test:coverage`                    |
| Lint and format                        | ESLint and Prettier check modes                                                                                                                 | `lint`, `format:check`             |
| End-to-end                             | Playwright against the built app                                                                                                                | `test:e2e`                         |

### 12.3 Azure Pipelines

`azure-pipelines.yml` at the repository root defines these stages, in this order. A failing stage stops the pipeline:

1. **Install:** `bun install --frozen-lockfile`, with the Bun version pinned in the repository.
2. **Static checks:** `bun run check`.
3. **Tests with coverage:** `bun run test:coverage`. Publish the coverage report.
4. **Build:** `bun run build`.
5. **End-to-end:** `bun run test:e2e` with Playwright installed. Publish the test report and traces on failure.

Triggers: every pull request, and every push to the default branch. Branch protection requires the pipeline to pass before a merge. Secrets for CI, if any, come from a variable group marked secret, never from the YAML file.

### 12.4 Tests for the checks

Each check has a fixture that breaks its rule: for example, a `shared/` file that imports from `server/`, a path-aliased import, a circular pair of modules, an undocumented script, a fake secret, and a coverage run below 80%. The check must fail on each fixture. This means a change to a check is itself tested.

## Consequences

- A developer can run the whole gate with one command, before pushing.
- Each rule the product owner asked for maps to one named script, so a failure says which rule broke.
- Documentation of scripts is enforced, not just requested.
- **Negative:** `gitleaks` is an external binary. The `check:secrets` script prints the install instruction if it is missing and fails.
- **Negative:** the pipeline takes longer with browser installs. Caching is recommended (ENG-68).

## Alternatives considered

- **Checks only in CI, not as scripts:** developers would only learn of failures after pushing.
- **GitHub Actions:** the repository is in Azure DevOps, so Azure Pipelines keeps the pipeline next to the code and the work items.
- **Secret checks by regular expression alone:** easy to write but misses many formats. `gitleaks` has a maintained rule set, and the allow file keeps false positives in review.
