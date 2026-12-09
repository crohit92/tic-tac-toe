# ADR 0001: Stack and runtime

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** cross-cutting
- **Sources:** `01-requirements.md` D2, D3, D6, D7, A12, NFR-05, NFR-06

## Context

The product owner chose the stack in the requirements questionnaire (D3): a Bun and TypeScript server with Socket.IO, and a React and Tailwind CSS client, delivered as a responsive web app (D2). The rest of the toolchain (bundler, validation library, end-to-end runner) was not chosen. If each PBI picks these for itself, the packages drift apart. This record fixes the toolchain once.

## Decision

| Concern | Choice |
|---|---|
| Runtime, package manager, test runner, server bundler | **Bun**, one pinned version (`packageManager` field in the root `package.json`). CI and developers use the same version. |
| Language | **TypeScript** with `strict: true` and `noUncheckedIndexedAccess: true` in every package. |
| Realtime transport | **Socket.IO v4**: the `socket.io` server on Bun through the official Bun engine (`@socket.io/bun-engine`), and `socket.io-client` in the browser. |
| Input validation | **zod**, with schemas defined once in `packages/shared` (ADR 0006). |
| Web UI | **React 18 or later**, bundled by **Vite**. Styling with **Tailwind CSS** only, with no other CSS framework or CSS-in-JS. |
| Client state | React state plus small hand-written stores read through `useSyncExternalStore` (ADR 0014). No state-management library. |
| Routing | No router library. The app has three screens, chosen from application state (ADR 0014). |
| Storage | Server memory only (ADR 0005). No database, Redis or other external service. |
| Unit and component tests | `bun test` for every package. Component tests use React Testing Library with `happy-dom` under `bun test`. |
| End-to-end tests | **Playwright** (ADR 0016). |

Lint, format and CI tooling are decided by the quality-gate ADRs (PBI P02), not here.

**Fallback:** if the Bun engine fails a verification that an implementation PBI must run first (connect, reconnect, acknowledgements, rooms), the server attaches Socket.IO to a `node:http` server under Bun's Node compatibility layer instead. That change is recorded in a new ADR that supersedes this row. Nothing else in this record changes.

## Alternatives considered

- **Node.js for the server:** the most-used Socket.IO platform, but it goes against the stakeholder's choice (D3). It remains the fallback above.
- **Plain WebSocket (`Bun.serve` websockets):** smaller, but it would mean writing reconnection, acknowledgements and heartbeats by hand. D3 names Socket.IO.
- **Next.js or another server-rendered framework:** adds a server rendering layer that a single-page game does not need, and a second server next to Socket.IO (NFR-05).
- **Redux, Zustand or React Router:** each solves a problem larger than this app has. Each one is another dependency to keep up to date and another way to write the same code.
- **Vitest or Jest for tests:** a second test runner next to `bun test`, with no extra benefit for this code.

## Consequences

- One language, one package manager and one test runner across all packages.
- Shared zod schemas give one contract on both sides of the socket.
- Deployment is one process with no external services (NFR-05).
- **Risk:** Socket.IO on Bun is newer than Socket.IO on Node. The fallback limits the impact to the server's composition root (ADR 0012).
- **Risk:** `happy-dom` is not a real browser. Behaviour that depends on layout (360 px, FR-60) is checked in Playwright, not in component tests.
