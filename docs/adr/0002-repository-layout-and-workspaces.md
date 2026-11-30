# ADR 0002: Repository layout: library, applications and test suite

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `02-build-spec-for-ai-agent.md` section 3; `03-module-architecture.md` section 2; `04-engineering-standards.md` sections 2 and 8

## Context

The repository must separate code that is shared (the wire contract) from code that is deployed (the server and the browser app). The engineering standards require that the shared library never depends on an application, and that the dependency direction is checked by tools (ADR 0009). The layout must make that direction obvious from the folder names.

## Decision

Use a single repository with **Bun workspaces** and three top-level packages, plus a test suite:

| Folder    | Kind        | Contents                                                    | May depend on                                                    |
| --------- | ----------- | ----------------------------------------------------------- | ---------------------------------------------------------------- |
| `shared/` | Library     | `protocol.ts`: types, zod schemas, error codes, event names | zod only                                                         |
| `server/` | Application | Socket.IO server, room and game logic, storage              | `shared/`                                                        |
| `client/` | Application | React and Vite single-page app                              | `shared/`                                                        |
| `e2e/`    | Test suite  | Playwright tests against the running app                    | nothing in the source tree; talks to the app through the browser |

Other top-level files: `docs/`, root `package.json` (workspaces and all scripts from `04-engineering-standards.md` section 9), `azure-pipelines.yml`, `README.md`, `CONTRIBUTING.md`, `.gitignore`, `.env.example`, `.editorconfig`, and the Prettier and ESLint configuration.

The library is the only package that both applications import. It contains no runtime state, no I/O and no environment access.

## Consequences

- The direction of dependency is visible in the folder names and in `package.json`.
- A change to the wire protocol is made once, in `shared/`, and both applications pick it up. A TypeScript build error shows any mismatch.
- The e2e suite is independent of the server's code, so it tests what a user sees.
- **Negative:** three packages and a workspace file add set-up work. Accepted, because the boundary is a stated requirement.

## Alternatives considered

- **One flat `src/` folder:** no enforced boundary between protocol and application code.
- **Separate repositories for server, client and shared:** adds release coordination for a small team, and makes the shared contract harder to change atomically.
- **Putting the game rules into `shared/`:** would make the library hold application behaviour and would let the client bundle the rules. Game rules stay in the server (ADR 0004).
