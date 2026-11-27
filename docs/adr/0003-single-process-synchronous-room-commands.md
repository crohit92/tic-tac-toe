# ADR 0003: Single server process with synchronous room commands

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `01-requirements.md` D6, D10, NFR-08, NFR-09; `02-build-spec-for-ai-agent.md` section 5.1; `03-module-architecture.md` section 4.4

## Context

Two players act on the same room at nearly the same time: one moves while the other disconnects, or two clicks arrive together. The room state must never be half-updated when a second request arrives. With no database, there are no transactions or row locks to rely on.

The product owner accepted that rooms are lost when the server restarts (D6), so all state lives in one process.

## Decision

- Run one server process. All room state is in that process's memory.
- Each room command (create, join, resume, move, leave, disconnect, activity, sweep, scheduled restart) is a **synchronous unit of work**. It reads the room, applies the change, and writes it back once. No `await` appears between reading and writing.
- JavaScript runs one task at a time, so this gives the same guarantee as a lock without a lock.
- Events for connected players are sent only after the write succeeds. A player never receives a state that was not stored.
- Scheduled work (next game, sweep) goes through the same path. Before it acts, it reloads the room and checks that the state is still the one it was scheduled for.

## Consequences

- No locks, transactions or version checks are needed inside a room.
- The rule is easy to check in review: no `await` between load and save in a room command. The engineering standards list this as a review item.
- **Negative:** the app cannot run on more than one process. This is accepted for v1.0 (NFR-09). Scaling out needs a new ADR and a shared store.
- **Negative:** a slow synchronous operation would delay every room. Room commands must stay small. The domain does no I/O.

## Alternatives considered

- **Per-room async locks:** allows awaits inside commands, but adds a lock and deadlock risk for no gain at this size.
- **Optimistic concurrency with version numbers:** needed with a database. Here it would guard against a case that cannot occur in one process.
- **An actor per room:** a clean model, but more machinery than two players need.
