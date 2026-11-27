# ADR 0007: Injected clock, randomness and room storage

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `03-module-architecture.md` principle 4, sections 4.2 to 4.4 and 7; `02-build-spec-for-ai-agent.md` sections 4.3, 5.1, 7.1, 7.8; `01-requirements.md` D6, D10

## Context

The room logic depends on three things it does not control: the current time (timers, activity, inactivity), random values (room codes, session tokens, the X/O draw), and room storage. If the logic reads these directly, tests must either wait for real time or patch global functions. The 30-minute rule and the 10-second restart cannot be tested quickly that way, and tests become fragile.

## Decision

- The room service, the timer functions and the sweep **receive** their dependencies. They do not call `Date.now`, `Math.random`, `setTimeout` or `process.env` directly (ENG-48).
- The dependencies are plain values passed in when the service is created (`RoomServiceDeps` in `03-module-architecture.md` section 4.4):
  - `now: () => number` (clock),
  - `randomInt: (max) => number` (random source for the X/O draw and room codes),
  - `randomToken: () => string` (session tokens),
  - `store: RoomStore` (room and session storage),
  - `events: RoomEvents` (outbound notifications to the socket handlers),
  - `config` (timeouts).
- The composition root (`server/src/index.ts`) is the only place that creates the real implementations. Tests pass fakes.
- The room store is an in-memory map that returns copies, so a caller that changes a room without saving it cannot change stored state (`03-module-architecture.md` section 4.3).
- The timer and the sweep use `setTimeout` and `setInterval` in `index.ts` and pass the job into the service, so the service itself stays free of timers.

## Consequences

- The 30-minute rule and the 10-second restart are tested in milliseconds by moving a fake clock forward.
- The service can be tested without Socket.IO or real timers.
- Replacing the storage or the transport changes only the composition root and the store, not the room rules.
- **Negative:** the constructor takes several dependencies. Accepted for testability.
- **Negative:** the function signatures are a contract. Adding a dependency is a change that the pull request must list (`03-module-architecture.md` section 8).

## Alternatives considered

- **Patching globals in tests:** fragile and hides what the code depends on.
- **A dependency-injection container:** adds a library and indirection for a handful of values. Plain parameters are enough.
- **Reading time in the browser:** two clocks would disagree. The server clock is the only one used for game decisions (build spec section 6.5).
