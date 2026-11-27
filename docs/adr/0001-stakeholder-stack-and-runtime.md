# ADR 0001: Stakeholder stack and runtime constraints

- **Status:** Accepted
- **Date:** 2026-11-27
- **Deciders:** Product owner
- **Source:** `01-requirements.md` decisions D9 and D10; `02-build-spec-for-ai-agent.md` section 2; Socket.IO's Bun engine article (https://socket.io/blog/bun-engine/)

## Context

The product owner chose the technology stack in the requirements questionnaire, then confirmed that Redis is dropped and that Socket.IO runs on Bun through the Bun engine. The build team must work inside these choices, so they are recorded once here.

## Decision

- **Runtime and package manager:** Bun, latest stable, for install, run, test and build.
- **Language:** TypeScript with `strict: true` in every package (ENG-03).
- **Real-time transport:** Socket.IO on the server and in the browser. The server runs on Bun using the Bun engine.
- **Validation:** zod schemas, shared by server and browser through the library (ADR 0002).
- **Frontend:** React 18 or later with Vite. Styling with Tailwind CSS only.
- **Storage:** no database and no Redis. Room state lives in the server process (ADR 0003, D10).
- **End-to-end tests:** Playwright.

## Consequences

- One language and one package manager across the whole project.
- Shared zod schemas keep the wire protocol consistent between server and browser.
- No external service is needed to run the app. Deployment is one process.
- **Risk:** Socket.IO on Bun is newer than on Node. Milestone M1 in the build spec verifies it first. If it fails, the server runs on Node, and a new ADR records that change. Nothing else here changes.
- **Constraint:** state lives in one process, so the app cannot scale out without a new ADR.

## Alternatives considered

- **Node.js for the server from the start:** the best-tested Socket.IO path, but it departs from the stakeholder's choice. It is the documented fallback.
- **Redis or a database:** rejected by the stakeholder (D10).
