# ADR 0011: Server: rooms, seats and room lifecycle

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `apps/server` (rooms)
- **Sources:** `01-requirements.md` D8, D10, A1, A2, A4 to A8, A13, FR-03, FR-05 to FR-07, FR-10, FR-11, FR-13 to FR-15, FR-30, FR-31, FR-43, FR-51 to FR-54; AC-01 to AC-07, AC-11

## Context

The room is the core of online play. It must handle create and join, random marks, moves, wins and draws, the rematch countdown, pause while a seat is disconnected, leaving, and deletion. Each rule is simple, but the combinations are many: a leave during a countdown, a disconnect during a pause, a join into a room whose other player is offline. If those combinations are handled in socket handlers, they spread across the code and are hard to test. This record defines the room's state, its transitions, and where the code lives.

## Decision

### Code layout (`apps/server/src/rooms/`)

| File | Role | Depends on |
|---|---|---|
| `room.ts` | The `Room` type and **pure transition functions**: `(room, input, now, random) → { room } \| { error }`. No I/O, no ports. | `@ttt/shared` |
| `roomCode.ts` | `generateRoomCode(random)`: 6 characters from the A4 alphabet, each chosen with `random.int(32)`. | `@ttt/shared` |
| `roomStore.ts` | In-memory store (ADR 0005). | none |
| `roomService.ts` | One method per command, plus `tick()` (ADR 0013). Each method loads the room, calls a transition, saves, then publishes. Synchronous (ADR 0005). | the files above, injected ports (ADR 0004), `publish` |
| `view.ts` | `toView(room, seat, now): RoomView` (ADR 0006). | `@ttt/shared` |

`roomService` has no knowledge of Socket.IO. It reports changes through an injected `publish(code: string, room: Room | null)`, which the gateway (ADR 0012) turns into `room:state` messages.

### State

```ts
interface SeatState {
  name: string; token: string; mark: Mark | null; connected: boolean;
}
interface Room {
  code: string;
  seats: { A: SeatState | null; B: SeatState | null };
  wins: { A: number; B: number }; // scores belong to seats, not occupants (FR-31)
  draws: number;
  phase: "waiting" | "playing" | "countdown";
  game: Game | null;           // null only in "waiting"
  firstMover: Mark | null;     // first mover of the current or last game of this pairing
  result: RoomView["result"];  // set only in "countdown"
  nextGameAt: number | null;   // set only in "countdown" while not paused
  clocks: ClockState;          // ADR 0010
  emptySince: number | null;   // time the last connected seat disconnected; null while anyone is connected
}
```

**Paused** is derived, never stored: `phase !== "waiting"` and an occupied seat has `connected === false` (FR-51).

**Invariant (D10, FR-54):** `emptySince` is `null` whenever any occupied seat is connected, and is a time whenever no occupied seat is connected. Every transition below must leave the room in a state that satisfies it. `room.ts` exports `checkInvariants(room)`, and the transition tests call it on every result.

### Transitions

| Input | Rule |
|---|---|
| **create** `{ name }` | New room with Seat A = creator (connected, `mark: null`), wins and draws 0. `phase: "waiting"`. The code is generated, and regenerated while it collides with an existing room. After 10 collisions, `INTERNAL`. (FR-03, FR-10) |
| **join** `{ code, name }` | Unknown code → `ROOM_NOT_FOUND`. Both seats occupied → `ROOM_FULL`. Otherwise the joiner takes the free seat: B if free, otherwise A, because A can be free after a leave. The joiner's seat is `connected: true`, and `emptySince = null`, because someone is now connected. Now both seats are occupied, so the room **starts a pairing**: `random.int(2) === 0` gives Seat A X, otherwise Seat A gets O. Then `game = newGame("X")`, `firstMover: "X"`, `phase: "playing"`, and X's clock runs unless the room is paused. (D8, FR-11) |
| **move** `{ seat, index }` | Phase not `playing` → `GAME_NOT_ACTIVE`. Paused → `GAME_PAUSED`. Otherwise `applyMove(game, index, seat's mark)` (ADR 0008). On a rule error, the mapped error code. On success with no outcome: the other clock runs. On a win: `wins[winning seat] + 1`. On a draw: `draws + 1`. Then `phase: "countdown"`, `result` set, `nextGameAt = now + REMATCH_COUNTDOWN_MS`, clocks stopped. (FR-13, FR-14, FR-15, FR-30) |
| **next game** (from `tick`, ADR 0013) | Only when phase is `countdown`, not paused, and `now >= nextGameAt`: `firstMover = nextFirstMover(firstMover)`, `game = newGame(firstMover)`, `result` and `nextGameAt` cleared, `phase: "playing"`, the first mover's clock runs. (FR-15, A2) |
| **disconnect** `{ seat }` | `connected: false`. If no seat is connected any more, `emptySince = now`. If the room is now paused: clocks stop; in a countdown, `nextGameAt = null`. |
| **resume** `{ seat }` | `connected: true`, `emptySince = null`. If the room is no longer paused: in `playing`, the clock of the side to move runs; in `countdown`, `nextGameAt = now + REMATCH_COUNTDOWN_MS` (a full countdown again). (FR-52) |
| **leave** `{ seat }` | The seat becomes free and its token is removed from the index. `wins` and `clocks` are kept, because they belong to the seat (A8, FR-31, ADR 0010). If the other seat is also free → the room is **deleted at once**. Otherwise: `phase: "waiting"`, `game`, `firstMover`, `result`, `nextGameAt` cleared, the remaining seat's `mark: null`, clocks stopped. The current game is abandoned with no score change. If the remaining seat is disconnected, `emptySince` is set to now if it is not already set. (FR-53, AC-11) |
| **expire** (from `tick`) | `emptySince !== null` and `now - emptySince >= ROOM_EMPTY_TTL_MS` → delete. Nobody is connected, so nobody is notified. A later resume gets `ROOM_CLOSED` (FR-54, D10). |

Every transition that changes the room goes through `roomService`, which saves and then publishes. Transitions that fail change nothing and publish nothing.

### Configuration

`REMATCH_COUNTDOWN_MS` (default 5000, A1) and `ROOM_EMPTY_TTL_MS` (default 1800000, D10) come from configuration (ADR 0012), so a deployment can tune them. End-to-end tests keep the defaults and move the server clock instead (ADR 0016).

## Alternatives considered

- **Logic in the socket handlers:** mixes transport and rules, and needs a socket to test each rule.
- **An explicit state machine library:** the room has three phases and a derived pause flag. A table of transitions in plain functions is shorter and clearer.
- **Store `paused` as a field:** it could disagree with the seats' `connected` flags. Deriving it removes that bug.
- **Keep marks across pairings:** D8 assigns marks when the second player joins, so a new pairing draws again.
- **Continue the countdown during a pause:** the next game would start while a player is away, then pause at once. Restarting the countdown on resume is clearer for both players.

## Consequences

- Every rule is a pure function, tested with plain values and a fake clock and random source.
- `roomService` tests cover the save-then-publish order and the store interaction with fakes.
- `tick` tests include the case that breaks without the invariant: the only player disconnects, then someone joins after 10 minutes. Advancing the fake clock past 30 minutes from the first disconnect must **not** delete the room. The same case is tested after a leave that left a disconnected seat.
- **Negative:** a game abandoned by a leave is lost. That is the A8 rule.
- **Negative:** a room with one connected player waiting forever never expires. D10 expires rooms only when nobody is connected.
