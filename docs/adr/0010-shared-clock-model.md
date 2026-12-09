# ADR 0010: Shared library: chess-clock model and arithmetic

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `packages/shared` (clocks), used by `apps/server` and `apps/web`
- **Sources:** `01-requirements.md` D9, A3, FR-40 to FR-43, NFR-04; AC-06, AC-08, AC-10

## Context

A3 defines clocks chess-clock style: a player's clock runs only during their own turn, and only while the game is not paused. Total is the sum of both clocks, and clocks accumulate across the session. FR-43 stops clocks while paused, during the rematch countdown and while waiting for an opponent. Online, the server owns the values (FR-42), and browsers tick locally between updates. vs Computer needs the same clocks with no server. Device clocks differ, so a browser cannot simply count seconds from its own start time.

## Decision

### State

```ts
interface ClockState<K extends string = "A" | "B"> {
  spent: Record<K, number>; // milliseconds accumulated while not running
  running: K | null;        // whose clock is running now, or null
  since: number | null;     // clock time when `running` started; null when running is null
}
```

Online, `K` is the seat (`"A" | "B"`). In vs Computer, `K` is `"human" | "computer"`. The state is plain data, so it can be stored, cloned, sent in a `RoomView` and written to `sessionStorage`.

### Functions (`packages/shared/src/clock/`, all pure)

| Function | Result |
|---|---|
| `newClocks(keys)` | All `spent` values 0, nothing running. |
| `runClock(state, who, now)` | Stops the running clock (adds `now - since` to it), then starts `who` at `now`. Starting the clock that is already running changes nothing. |
| `stopClocks(state, now)` | Adds `now - since` to the running clock and sets `running` and `since` to `null`. No change if nothing runs. |
| `readClock(state, who, now)` | `spent[who]`, plus `max(0, now - since)` if `who` is running. |
| `readTotal(state, now)` | The sum of `readClock` for every key. |
| `formatDuration(ms)` | Whole seconds, rounded down. Under one hour: `mm:ss` with two-digit minutes (`04:07`). From one hour: `h:mm:ss` (`1:02:03`). FR-40. |

### When a clock runs

A clock runs if and only if a game is in progress, it is that side's turn, and the game is not paused. The owner of the state calls the functions at every transition:

| Transition | Call |
|---|---|
| A game starts (first game or after the countdown) | `runClock(first mover)` |
| A legal move that does not end the game | `runClock(the other side)` |
| A move that ends the game (win or draw) | `stopClocks` (FR-43: not during the countdown) |
| The game pauses (a seat disconnects, ADR 0011) | `stopClocks` |
| The game resumes | `runClock(side to move)` |
| A player leaves, so the room waits (A8) | `stopClocks` |

There is no other way to change clock state. While waiting for an opponent, nothing runs (FR-43).

### Online display (FR-42)

- The server reads its injected clock for every transition. Each `RoomView` carries `clocks` and `serverNow`.
- When a view arrives, the browser computes `offset = view.serverNow - clientNow()`, using its injected clock at receipt.
- Between updates, the browser redraws every second with `readClock(view.clocks, who, clientNow() + offset)`. Each new view replaces both the state and the offset, so the display corrects itself on every update.
- The browser never calls `runClock` or `stopClocks` on online state.

### Ownership of clocks

Clocks belong to **seats**, like scores (FR-31). When a player leaves and someone else takes the seat, the new player continues from the seat's time, and Total stays the sum of both seats. A new room starts at zero.

## Alternatives considered

- **Tick counters (`+1` every second):** drift, skipped ticks in background tabs, and each browser counts differently.
- **Wall-clock time in the room since join:** contradicts A3, which counts only the player's own turns.
- **Browser computes clocks from its own clock:** two devices with different clocks would show different values (G2).
- **Resetting clocks for a new occupant of a seat:** would break "Total is the sum of both clocks" for the room's history, and would differ from how scores behave. Recorded as a possible change if the product owner asks.

## Consequences

- One small module serves both modes and is fully testable with plain numbers.
- Both online screens show the same values (G2), within the network delay of the last update.
- After a refresh, the online clock is correct as soon as the resume acknowledgement arrives (AC-06). vs Computer restores its clock state from `sessionStorage` (ADR 0015).
- **Negative:** network delay makes the computed offset slightly early or late, by up to half a round trip. The display can jump by a fraction of a second at each update. Accepted.
