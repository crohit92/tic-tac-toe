# ADR 0006: Realtime protocol: commands, views and error codes

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** cross-cutting (contract in `packages/shared`, used by `apps/server` and `apps/web`)
- **Sources:** `01-requirements.md` FR-03, FR-05 to FR-07, FR-10 to FR-16, FR-30, FR-31, FR-40 to FR-43, FR-50 to FR-55, NFR-01, NFR-03, A4 to A8

## Context

The server owns online state (ADR 0003), so the browser needs a precise contract: what it may send, what it gets back, and how it learns about changes it did not cause. Two shapes are common. Sending only changes (deltas) gives small messages, but a browser that misses one message shows wrong state after a reconnect. Sending the full state is larger, but each message is correct on its own. A 3x3 room is a few hundred bytes, so size is not a concern.

## Decision

### Shape

- **Browser to server: commands.** Each command is a named Socket.IO event with one payload object and an **acknowledgement callback**. Every command gets exactly one acknowledgement.
- **Server to browser: full views.** After every stored change to a room, the server sends `room:state` with a complete `RoomView` to **each connected seat**, built for that seat. The browser replaces its copy with it.
- The contract lives in `packages/shared/src/protocol/`: event names (`events.ts`), zod schemas for every command payload (`commands.ts`), the `RoomView` type (`view.ts`), error codes (`errors.ts`) and `PROTOCOL_VERSION` (`version.ts`). Both applications import these, and neither redefines them.

### Commands (browser to server)

| Event | Payload | Success acknowledgement |
|---|---|---|
| `room:create` | `{ name }` | `{ ok: true, code, seat: "A", token, view }` |
| `room:join` | `{ code, name }` | `{ ok: true, code, seat, token, view }` |
| `room:resume` | `{ code, token }` | `{ ok: true, seat, view }` |
| `game:move` | `{ index }` (integer 0 to 8) | `{ ok: true }` |
| `room:leave` | `{}` | `{ ok: true }` |

A failed command acknowledges `{ ok: false, error: ErrorCode }` and changes nothing.

Schema rules: `name` is trimmed, then must be 1 to 20 characters (A5). `code` is trimmed and upper-cased, then must be 6 characters from the A4 alphabet. `token` is a 43-character base64url string (ADR 0007). Unknown keys are rejected (`.strict()`). The browser validates with the same schemas before sending, so it can explain invalid input beside the field (FR-02). The server validates again.

### Events (server to browser)

| Event | Payload | When |
|---|---|---|
| `room:state` | `RoomView` | After every stored change to the room, to every connected seat. |
| `room:closed` | `{ reason: "superseded" }` | The same seat was resumed from another connection (ADR 0007). The browser shows "This room is open in another tab" and goes home. |

No other server events exist. Join, leave, disconnect and reconnect of the opponent are all visible in the next `room:state`.

### `RoomView`

```ts
type Seat = "A" | "B";
type Mark = "X" | "O";
interface SeatView { name: string; mark: Mark | null; connected: boolean }
interface RoomView {
  code: string;
  you: Seat;
  seats: { A: SeatView | null; B: SeatView | null }; // null = free seat
  wins: { A: number; B: number }; // per seat, kept when a seat is freed (FR-31)
  draws: number;
  phase: "waiting" | "playing" | "countdown";
  paused: boolean;               // true while an occupied seat is disconnected and phase is not "waiting"
  board: (Mark | null)[];        // 9 cells, index = row * 3 + column
  turn: Seat | null;             // set only in phase "playing"
  result: { kind: "win"; seat: Seat; line: [number, number, number] } | { kind: "draw" } | null; // set only in "countdown"
  nextGameAt: number | null;     // server time when the next game starts; set only in "countdown"
  clocks: ClockState;            // ADR 0010
  serverNow: number;             // server time when this view was built
}
```

The view never contains a session token, including the viewer's own. Tokens are sent only in the `room:create` and `room:join` acknowledgements.

### Error codes

| Code | Meaning | Shown to the user as |
|---|---|---|
| `INVALID_PAYLOAD` | The payload failed its schema. | The field message from the schema (FR-02), otherwise "Something went wrong. Please try again." |
| `ROOM_NOT_FOUND` | `room:join` with an unknown code. | "No room found with this code." (A7) |
| `ROOM_FULL` | `room:join` when both seats are taken. | "This room is full." (A6) |
| `ROOM_CLOSED` | `room:resume` for a code with no room. | "This room has closed" with a link home (FR-54). |
| `SESSION_INVALID` | `room:resume` for an existing room with a token that holds no seat in it. | Not shown; the browser makes a fresh join attempt (ADR 0007, FR-55). |
| `ALREADY_SEATED` | This connection already holds a seat and sent `room:create`, `room:join` or `room:resume`. | Not shown; this is a client bug. |
| `NOT_SEATED` | `game:move` or `room:leave` from a connection that holds no seat. | Not shown. |
| `GAME_NOT_ACTIVE` | `game:move` when phase is not `playing`. | Not shown. |
| `GAME_PAUSED` | `game:move` while paused. | Not shown. |
| `NOT_YOUR_TURN` | `game:move` from the seat not on turn. | Not shown. |
| `CELL_TAKEN` | `game:move` on an occupied cell. | Not shown. |
| `RATE_LIMITED` | The connection exceeded a limit (ADR 0012). | "Too many attempts. Please wait a moment." |
| `INTERNAL` | An unexpected exception in a handler. | "Something went wrong. Please try again." |

"Not shown" errors cannot happen through the normal UI, because the UI disables the control. They are logged to the browser console.

The user-facing texts live in `apps/web/src/messages.ts`, not in the library.

### Versioning

The browser connects with `auth: { protocol: PROTOCOL_VERSION }`. The server refuses a connection with a different version with the connect error `PROTOCOL_MISMATCH`. The browser then shows "A new version is available. Please reload." A change to any schema, event or `RoomView` field increases `PROTOCOL_VERSION` in the same commit.

## Alternatives considered

- **Delta events** (`cell_placed`, `turn_changed`): smaller messages, but the browser must apply every delta in order and rebuild state after a reconnect.
- **One view broadcast to the whole room:** simpler, but then `you` would have to be computed in the browser, and it is easier to leak per-seat data by mistake.
- **HTTP for commands with server-sent events for updates:** two channels and more latency than one socket (NFR-01).
- **Separate notice events** (`opponent_left`, `opponent_disconnected`): duplicate information that is already in the view, and can arrive out of order with it.

## Consequences

- A reconnect needs one `room:resume`; the acknowledgement carries the full view.
- The browser's online state is always one `RoomView`, which is easy to render and to test with fixtures.
- All input is validated by shared schemas on the server (NFR-03).
- A stale tab after a deploy fails clearly instead of sending commands the server does not understand.
- **Negative:** every change sends the whole view, a few hundred bytes. Acceptable at this size.
