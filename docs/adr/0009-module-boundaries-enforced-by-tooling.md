# ADR 0009: Module boundaries enforced by tooling

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `03-module-architecture.md` sections 3, 7 and 8; `04-engineering-standards.md` section 7 and section 8 (ENG-50, ENG-51)

## Context

The module architecture (`03-module-architecture.md`) defines which module may import which. A rule that only lives in a document drifts as the code grows. The engineering standards require the boundaries to be checked automatically and the build to fail on a violation.

## Decision

- Use **dependency-cruiser** with a configuration file at the repository root to enforce:
  - the allowed dependencies in `03-module-architecture.md` section 3 (for example, `server/src/game` imports only `shared/`, and `client/src/components` does not import `lib/socket.ts`),
  - no circular dependencies anywhere in the repository (ENG-45),
  - the forbidden imports in section 3 and ENG-40 to ENG-48.
- Use ESLint `no-restricted-imports` and `no-restricted-globals` as a second layer, for banned globals such as `Date.now` and `process.env` in the restricted modules (ENG-48).
- Run a separate **package check** that reads each `package.json` and fails if `shared/` lists `server` or `client` as a dependency (ENG-41), or if an application is listed as a dependency of the library (ENG-51).
- Run an **import check** that fails if any file in `shared/src` imports with a path alias, or imports another package by name, instead of a relative path (ENG-50). Third-party npm packages are allowed.
- All four checks run through `package.json` scripts listed in `04-engineering-standards.md` section 9: `check:deps`, `check:package-deps`, `check:imports`, and inside `check`.
- Each rule has a test fixture: a small file that breaks the rule, which the check must reject. The check configuration is therefore tested as well.

## Consequences

- A forbidden import fails the build, not a code review.
- The rules in `03-module-architecture.md` become executable. A change to a boundary means changing the configuration and, under section 8 of that document, adding an ADR.
- **Negative:** the configuration must be kept in line with the architecture document. The fixtures catch drift in the checks, but not in the document, so reviewers must compare both on changes to boundaries.
- **Negative:** another tool to learn and maintain.

## Alternatives considered

- **Review only:** does not scale and depends on people noticing.
- **ESLint import rules alone:** can express the restricted imports, but not circular dependencies across packages.
- **A custom script that walks imports:** works, but reinvents a tool with known limits. dependency-cruiser is already widely used for this purpose.
