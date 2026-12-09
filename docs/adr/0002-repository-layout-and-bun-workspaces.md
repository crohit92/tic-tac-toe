# ADR 0002: Repository layout and Bun workspaces

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** cross-cutting
- **Sources:** `01-requirements.md` section 8, D6, NFR-05, NFR-06, AR-1, AR-2, AR-3

## Context

Section 8 of the requirements proposes four modules: a shared library and two applications, plus an end-to-end suite. The server and the browser must use the same game rules (D6) and the same wire contract. The library must not depend on an application (AR-2), its imports must be relative (AR-1), and there must be no cycles (AR-3). These rules are easy to check only if each module is a separate package with its own declared dependencies.

## Decision

One repository with **Bun workspaces**. The root `package.json` declares `"workspaces": ["packages/*", "apps/*", "e2e"]`.

| Path | Package name | Kind | Contents | May import |
|---|---|---|---|---|
| `packages/shared` | `@ttt/shared` | Library | Game rules, computer opponent, clock arithmetic, protocol contract (ADRs 0008 to 0010, 0006) | `zod` only |
| `apps/server` | `@ttt/server` | Application | Socket.IO gateway, rooms, scheduling, static hosting (ADRs 0011 to 0013) | `@ttt/shared`, `socket.io`, `@socket.io/bun-engine`, `zod` |
| `apps/web` | `@ttt/web` | Application | React UI, socket client, vs-Computer controller (ADRs 0014, 0015) | `@ttt/shared`, `react`, `react-dom`, `socket.io-client` |
| `e2e` | `@ttt/e2e` | Test suite | Playwright tests (ADR 0016) | `@playwright/test` only. It drives the apps as black boxes and imports no workspace package. |

Rules:

1. **The library is source-only.** `packages/shared/package.json` sets `"exports": { ".": "./src/index.ts", "./testing": "./src/testing/index.ts" }`. Bun and Vite both compile TypeScript directly, so the library has no build step and no `dist/`. The `./testing` entry holds test fakes (ADR 0004) and is imported only by test files.
2. **Applications import the library by package name only:** `import { applyMove } from "@ttt/shared"` (or `"@ttt/shared/testing"` in tests). Deep imports (`@ttt/shared/src/...`) and relative paths that cross a package boundary (`../../packages/shared`) are forbidden.
3. **Inside `packages/shared`, every import of library code is relative** (`./rules/board`). The library never imports `@ttt/shared` or uses a path alias (AR-1). npm packages (only `zod`) are imported by name.
4. **No application imports another application.** `apps/server` does not import `apps/web` or the reverse. The server finds the built web assets on disk at run time (ADR 0012), not through an import.
5. **Each workspace lists what it imports** in its own `package.json`. The library's `dependencies` contain no `@ttt/*` package (AR-2).
6. **One `tsconfig.base.json` at the root** holds the strict settings (ADR 0001). Each package extends it. No package defines a `paths` alias that points into another package.
7. **Root files:** `package.json` (workspaces, pinned Bun version, root scripts), `bun.lock`, `tsconfig.base.json`, `README.md`, `CONTRIBUTING.md`, `.gitignore`, `.env.example`, `.editorconfig`. Lint, format and CI files are decided in PBI P02.

Production build output: `apps/web/dist` (Vite) and `apps/server/dist` (`bun build --target bun`). Both are ignored by git.

The tools that enforce rules 2 to 5 and AR-1 to AR-3 are chosen in PBI P02.

## Alternatives considered

- **One flat `src/` folder:** no package boundary, so AR-1 and AR-2 could only be checked by path conventions.
- **Separate repositories:** a change to the protocol would need coordinated releases across repositories.
- **Building the library to `dist/` and importing the output:** adds a build step and the risk of stale output in development, with no benefit, because both consumers compile TypeScript.
- **Path aliases (`@shared/*`) through `tsconfig` paths:** hides the package boundary, breaks AR-1 inside the library, and needs matching configuration in Bun, Vite and the tests.

## Consequences

- The dependency direction is visible in folder names and in each `package.json`, so a script can check it.
- A protocol or rules change is made once and type-checked against both applications in the same commit.
- The vs-Computer mode can bundle the same rules the server uses (D6), because the rules live in the library and not in the server.
- **Negative:** four `package.json` files and a workspace setup are more upfront work than a single package. Accepted, because the boundaries are mandatory (section 7.3).
- **Negative:** the e2e suite cannot reuse library constants such as error messages. It asserts on visible text, which is what users see anyway.
