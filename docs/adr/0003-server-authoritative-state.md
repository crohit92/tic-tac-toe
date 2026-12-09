# ADR 0003: Server-authoritative state for online games

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** cross-cutting (server and web client)
- **Sources:** `01-requirements.md` G2, FR-13, FR-14, FR-16, FR-42, NFR-03

## Context

Two browsers show one online game. If each browser computed the result, the screens could disagree after a lost packet, and a modified browser could claim a win or place a mark out of turn. The requirements say the server is authoritative (FR-16), owns clock values (FR-42), and validates all input (NFR-03).

## Decision

1. For online games, the server holds the **only** copy of the room: seats, marks, board, turn, phase, scores and clocks.
2. The browser sends **intents** only: create, join, resume, move and leave (the full list is in ADR 0006). A move intent contains only the cell index. It never contains a mark, a seat or a resulting board.
3. The server applies an intent with the shared rules (ADR 0008). It either stores the new state or rejects the intent with an error code (ADR 0006). A rejected intent changes nothing.
4. After each stored change, the server sends every connected player a **complete view** of the room (ADR 0006). The browser replaces its copy with that view.
5. The browser **never** decides whether a move is legal, whether a game is over, who won, whose turn it is, or what a clock reads. It may **disable** controls that the current view shows to be illegal (FR-13), as a usability aid. The server checks the move again.
6. No optimistic updates: a clicked cell shows the mark only when the next view arrives.
7. vs-Computer games are not covered by this record. They have no server, and the browser is the authority (ADR 0015).

## Alternatives considered

- **Rules run in both browsers, and the server relays moves:** two sources of truth that can disagree, and a modified browser can cheat.
- **Optimistic local moves, rolled back on rejection:** faster-feeling, but it adds rollback code. The 300 ms target (NFR-01) is met without it.
- **Peer-to-peer (WebRTC) between the browsers:** needs signalling and NAT traversal, and gives no neutral party for clocks or expiry.

## Consequences

- Both screens converge on every update, because each update is a full replacement (G2).
- Cheating by a modified client is limited to sending legal intents.
- The browser's online code contains no game logic, so it needs little testing beyond rendering views.
- **Negative:** each move takes one round trip before it appears, even on the mover's own screen. On a normal connection this is well within NFR-01.
