# ADR 0006: Room lifecycle and a single inactivity clock

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Product owner (rule D11), build team (design)
- **Source:** `01-requirements.md` D4, D11, A4, A5, A6, A7, FR-30 to FR-34, FR-46 to FR-51; `02-build-spec-for-ai-agent.md` sections 5.2, 7.1 to 7.7

## Context

The product owner's rules (D11):

- If both players are disconnected, the room closes 30 minutes after the last disconnect.
- If at least one player is connected, the room stays open only while that player is actively using the page.
- A player who minimises the browser and does nothing is treated as inactive, and the room is removed.

A connection-based timer cannot distinguish a connected but idle player from an active one, because a minimised tab can stay connected for hours. Separately, a player who disconnects must be able to return to the same seat with the room code (D4, FR-32). So the design separates **who is connected** from **who is using the room**, and keeps seats across reconnects.

## Decision

- Each seat is **occupied** or **free**. An occupied seat holds a session token, a display name and a time ledger. Whether it is connected is a separate attribute.
- A returning player is identified by the **session token**, not by the connection id (FR-33).
- The room has **one inactivity clock**, `lastActivityAt`. It is set to the current time when:
  - a connected player generates user input on the page; the browser reports this at most every 15 seconds (`room:activity`),
  - a player creates, joins, resumes or makes a move,
  - the last connected player disconnects, so the 30 minutes run from that moment.
- A disconnect while the other player is still connected does **not** change the clock.
- A sweep runs every `SWEEP_INTERVAL_MS` (10 seconds). It removes a room when `now - lastActivityAt >= ROOM_INACTIVITY_MS` (30 minutes). Connected players are told `room:closed { reason: "inactive" }` first.
- Focus, blur and tab visibility changes do **not** count as activity. Only input on the page does (FR-50).
- When both seats are empty through leaving (A5), the room is deleted at once.

## Consequences

- The rule matches D11, including the minimised-browser case and the both-disconnected case.
- Seats survive reconnects, because identity is the token.
- The clock is data on the room, so tests move time forward with an injected clock and never wait 30 minutes (ADR 0007).
- **Open point:** opening or resuming a page counts as activity, so reopening an idle room restarts its clock. This follows FR-50 as written, but the product owner has not confirmed it.
- **Negative:** a player who watches a video without touching the page is removed. This is the intended result under D11.

## Alternatives considered

- **Remove the room when no socket is connected:** a minimised tab would keep the room alive indefinitely.
- **Count heartbeats as activity:** heartbeats run even when the user is away, so they measure connection, not use.
- **Remove the room when the tab is hidden:** too strict. Players switch tabs to copy the code and come back.
- **One clock per seat:** more detail than the rule needs. D11 describes the room as a whole.
