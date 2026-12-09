# ADR 0004: Injected clock and randomness

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** cross-cutting (all packages)
- **Sources:** `01-requirements.md` NFR-04, NFR-03, D5, D8, D10, A1, A3, A4, A11, QG-5

## Context

Much of the behaviour depends on time or chance: the 5-second rematch countdown (A1), chess clocks (A3), the 30-minute empty-room expiry (D10), the computer's 300–600 ms delay (A11), random mark assignment (D8), the Easy and Medium computer (D5), room codes (A4) and session tokens (NFR-03). NFR-04 requires all of it to be testable without real waiting, and QG-5 requires a controllable clock in end-to-end tests. Code that calls `Date.now()` or `Math.random()` directly cannot meet these requirements.

## Decision

The shared library defines three small interfaces in `packages/shared/src/ports.ts`:

```ts
export interface Clock { now(): number }                 // epoch milliseconds
export interface Random { int(maxExclusive: number): number } // uniform integer in [0, maxExclusive)
export interface Scheduler {                             // both return a cancel function
  after(delayMs: number, job: () => void): () => void    // run once
  every(intervalMs: number, job: () => void): () => void // run repeatedly
}
```

Rules:

1. **Pure code takes values, not ports.** Rules, AI and clock arithmetic (ADRs 0008 to 0010) receive `now: number` or `random: Random` as arguments. They never read time or randomness from a global.
2. **Stateful code receives ports through its constructor or factory.** Examples are the server's room service (ADR 0011), the server ticker (ADR 0013) and the web vs-Computer controller (ADR 0015).
3. **Only a composition root creates real implementations:** `apps/server/src/main.ts` on the server and `apps/web/src/main.tsx` in the browser. Real implementations are:
   - `Clock`: `Date.now()`. On the server, when test controls are on (ADR 0016), a `ManualClock` instead. It has two modes: `follow` (real time plus an offset that a test can advance) and `frozen` (starts at the real time at start-up, then moves **only** when a test advances it).
   - `Random`: `crypto.getRandomValues`, with rejection sampling so that results are uniform. `Math.random` is not used anywhere.
   - `Scheduler`: `setTimeout` and `setInterval`, with their `clear` functions.
4. **Session tokens** come from a separate function `randomToken(): string` that returns 32 bytes from `crypto.getRandomValues`, encoded as base64url (256 bits, more than the 128 required by NFR-03). It is injected into the server the same way.
5. **The direct use of `Date.now`, `new Date()` without an argument, `Math.random`, `setTimeout`, `setInterval` and `crypto.getRandomValues` is forbidden** outside the composition roots and the files that implement the real ports. The lint rule that enforces this is chosen in PBI P02.
6. **Tests use fakes:** a `FakeClock` whose time moves only when a test calls `advance(ms)`, a `FakeRandom` that returns a scripted sequence, and a `FakeScheduler` whose jobs run when the test advances the fake clock. The fakes live in `packages/shared/src/testing/` and are exported from `@ttt/shared/testing` for use in test code only.
7. **The browser's display tick** (redrawing the clocks every second) also goes through the injected `Scheduler`, so component and Playwright tests can control it (ADR 0016).

## Alternatives considered

- **Patching globals in tests** (`Date.now = ...`, fake timers): affects all code at once, hides which code depends on time, and does not work across a process boundary in end-to-end tests.
- **A dependency-injection container:** a library and indirection for three values. Plain parameters are enough.
- **Seeded pseudo-random generator in production:** reproducible, but room codes and tokens must not be predictable (NFR-03). A seeded generator is used only in tests.

## Consequences

- The 30-minute expiry, the countdown, the clocks and the AI delay are tested in milliseconds (NFR-04).
- End-to-end tests can move the server's time forward through the `ManualClock` (ADR 0016).
- Any function that needs time or randomness shows it in its signature, which makes it visible in review.
- **Negative:** constructors take a few more parameters. Accepted.
- **Negative:** the `testing` export ships inside the library package. It is excluded from the web bundle because nothing in the app imports it, and a P02 boundary rule forbids production code from importing it.
