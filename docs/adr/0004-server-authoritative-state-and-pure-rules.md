# ADR 0004: Server-authoritative state and pure game rules

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `01-requirements.md` FR-13 to FR-20, FR-41 to FR-45, NFR-01; `02-build-spec-for-ai-agent.md` sections 4.2, 4.3, 7.3, 7.8; `03-module-architecture.md` principles 1 and 2, section 4.1

## Context

Two players on different computers play one game. Each sees the board, turn, scores and timers. If each browser computed its own state, the two screens could disagree, and a modified browser could claim a win. The timers must also match on both screens, even when the devices' clocks differ.

The rules themselves (win lines, draw, legal moves, first-move alternation) are small and well defined. They are the part most likely to hide a defect, so they must be easy to test on their own.

## Decision

- The **server owns** the only copy of the board, turn, phase, scores and timers.
- The browser sends **intent only**, for example `game:move { index }`. The server checks the move and either applies it or returns an error code.
- The rules live in `server/src/game/rules.ts`. This module is **pure**: it has no clock, no randomness, no storage and no network. It may import only from `shared/` (ENG-44).
- Timers are kept on the server from connect and disconnect times. The browser shows them using a server clock offset, so both screens agree (build spec section 6.5).
- The browser never decides whether a move succeeded, who won, or whose turn it is. It shows the values in the server's view.

## Consequences

- The two screens agree, because each server update replaces the previous one (ADR 0005).
- A modified browser cannot change the outcome, because the server validates every move.
- The rules can be tested exhaustively with no mocks: all eight win lines, draws, each illegal-move reason, and first-move alternation.
- **Negative:** every move costs a round trip to the server. The target of one second (NFR-01) is achievable on ordinary broadband.
- **Negative:** no optimistic move is shown; the client waits for the server. This is accepted for simplicity.

## Alternatives considered

- **Rules in the browser with the server checking results:** a modified browser could still claim a win. Rejected.
- **Rules in the shared library:** the browser would bundle the rules and could tempt display code to decide outcomes. Keeping the rules in the server keeps the library to contracts only.
- **Peer-to-peer connection between the browsers:** needs signalling and NAT traversal, and gives no single source of truth for timers.
