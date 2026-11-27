# ADR 0005: Realtime protocol: commands with acknowledgements, per-viewer views

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `02-build-spec-for-ai-agent.md` sections 6.1 to 6.5; `03-module-architecture.md` section 4.6

## Context

Both browsers must show the same board, turn, scores and timers (FR-12, FR-21, FR-41, NFR-01). The protocol decides what the browser sends, what it receives, and how it learns that a request succeeded. Sending only changes (deltas) is smaller, but a browser that misses one event after a reconnect can show a wrong state. Sending the full state is larger, but always correct.

## Decision

- **Browser to server: commands only.** Each command is a named Socket.IO event with a payload validated by a zod schema from `shared/protocol.ts`, and an acknowledgement callback.
- **Server to browser: full views.** After each stored change, the server sends `room:state` to every connection in the room. The payload is the complete `RoomView` for that viewer, and the browser replaces its state with it.
- **Per-viewer views.** Each view shows the viewer's own seat and the opponent's public fields. Session tokens are never included.
- **One acknowledgement per command**: `{ ok: true, ... }` or `{ ok: false, error }`, where `error` is a code from `shared/protocol.ts`.
- **Separate events for membership changes** (`room:opponent_left`, `room:opponent_disconnected`, `room:opponent_reconnected`) and for `room:closed`, so the browser can show a notice. The state itself still comes in `room:state`.
- **Invalid payloads** return `INVALID_PAYLOAD` and change nothing.
- **Server time** is included in each view (`timers.serverNow`), so the browser can compute its clock offset.

## Consequences

- A reconnect is simple: the browser resumes and receives one full view.
- The browser needs no game logic, so the two screens cannot disagree for long.
- The contract is testable. Schemas check both directions, and integration tests drive the protocol with two socket clients (ENG-12).
- **Negative:** each update sends the whole view. For a 3x3 board and two players the payload is a few hundred bytes, which is acceptable.
- **Negative:** a client that misses an event may show a stale state until the next `room:state`. The connection status notice covers the gap.

## Alternatives considered

- **Delta events** (`cell_placed`, `turn_changed`): smaller, but the browser must rebuild state correctly after every missed event.
- **HTTP for moves with polling for updates:** adds latency and load, and makes the one-second target harder (NFR-01).
- **One shared view for both players:** would expose the other player's session token. Per-viewer views avoid that.
