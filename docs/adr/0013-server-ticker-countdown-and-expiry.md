# ADR 0013: Server: one ticker for the rematch countdown and room expiry

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `apps/server` (scheduling, clocks, expiry)
- **Sources:** `01-requirements.md` D10, A1, A3, FR-15, FR-40 to FR-43, FR-54, NFR-02, NFR-04; AC-04, AC-05, AC-07, AC-08

## Context

Two things on the server happen because time passes, not because someone acted: the next game starts when the countdown ends (A1, FR-15), and a room is deleted after 30 minutes with nobody connected (D10, FR-54). Clocks also depend on time, but they only need reading at transitions (ADR 0010), not a timer.

A `setTimeout` per room is the obvious design, but it has two problems. First, the timer must be cancelled or checked at every pause, resume and leave. Second, end-to-end tests move the server's clock forward through the `ManualClock` (ADR 0016), and a `setTimeout` waits for real time no matter what the clock says.

## Decision

1. **One ticker.** `main.ts` calls `scheduler.every(TICK_INTERVAL_MS, () => roomService.tick())` once at start-up (default 250 ms).
2. **`roomService.tick()`** reads `now` from the injected clock once, then goes through every room code in the store. For each room it applies, in this order:
   - **expire:** `emptySince !== null && now - emptySince >= ROOM_EMPTY_TTL_MS` → delete the room and remove its tokens from the index;
   - **next game:** `phase === "countdown"`, not paused, `nextGameAt !== null && now >= nextGameAt` → the next-game transition (ADR 0011), save, publish.
   Each room is its own synchronous unit of work (ADR 0005). An exception in one room is logged and does not stop the others.
3. **No per-room timers exist.** Due times are data on the room (`nextGameAt`, `emptySince`). Pause, resume and leave change that data. There is nothing to cancel.
4. **Clocks** are not ticked by the server. They are stored as `ClockState` and read at transitions and in `toView` (ADR 0010).
5. **The countdown display** in the browser uses `nextGameAt` from the view and the clock offset, so both screens count down from the same server time.
6. **Accuracy:** the next game starts up to `TICK_INTERVAL_MS` after `nextGameAt`. Expiry happens up to `TICK_INTERVAL_MS` after 30 minutes. Both are well within what a person can notice.
7. **Tests** call `tick()` directly after moving a `FakeClock` forward. End-to-end tests advance the `ManualClock`, and the test route runs `tick()` at once (ADR 0016).

## Alternatives considered

- **A `setTimeout` per room for the countdown and for expiry:** exact timing, but each pause, resume, leave and delete must cancel or reschedule. A missed cancel starts a game in a paused room. Timers also ignore the test clock.
- **A separate, slower sweep for expiry (for example every 10 s) plus timers for the countdown:** two mechanisms where one is enough.
- **Expire lazily, only when someone tries to use the code:** rooms that nobody visits again would stay in memory for ever, against D10.

## Consequences

- One code path handles everything time-driven, and it is tested by moving a fake clock.
- Changing time in end-to-end tests works without any special code in the rules.
- **Negative:** `tick()` visits every room four times a second. For 500 rooms (NFR-02) that is about 2,000 cheap checks per second, which is negligible. If room counts grow by orders of magnitude, an index sorted by due time would replace the full scan, with no change to the rules.
