# ADR 0005: In-memory room storage in a single process

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** cross-cutting (server)
- **Sources:** `01-requirements.md` D7, D10, NFR-02, NFR-05, section 2.2

## Context

D7 says rooms live in server memory only: they survive a page refresh but not a server restart. No database, Redis or other store is allowed (section 2.2). NFR-02 asks for at least 500 concurrent rooms on one process. Two players can act on the same room at nearly the same moment, for example one moves while the other disconnects. Without a database there are no transactions, so the design has to rule out half-applied changes some other way.

## Decision

1. **One server process** holds all rooms. There is no clustering and no worker threads for room logic.
2. **`RoomStore`** (`apps/server/src/rooms/roomStore.ts`) is the only place rooms are kept. It holds two maps:
   - `rooms: Map<RoomCode, Room>`,
   - `tokens: Map<SessionToken, { code: RoomCode; seat: "A" | "B" }>`, an index for resume (ADR 0007).
3. **The store returns copies and stores copies** (`structuredClone`). Changing an object you read has no effect until you call `save`. The store's methods are `get(code)`, `save(room)`, `delete(code)`, `codes()`, `findByToken(token)` and `count()`.
4. **Every room command is one synchronous unit of work:** read the room, compute the new room with pure functions, save it, then emit views. There is **no `await`** between the read and the save. JavaScript runs one task at a time, so no other command can see a half-applied change. No locks or version numbers are used.
5. **Views are emitted only after the save succeeds.** A player never sees state that was not stored.
6. **Scheduled work** (rematch start, expiry, ADR 0013) runs through the same command path, and checks the stored state before it acts.
7. **Capacity:** a room is a few hundred bytes plus two connections, so 500 rooms fit easily in memory. Room commands do no I/O, so each one finishes in microseconds. Nothing in the store limits the number of rooms. A load test for NFR-02 belongs to the server PBIs.
8. **Restart:** on restart all rooms are lost (D7). Browsers that try to resume get `ROOM_CLOSED` (ADR 0007).

## Alternatives considered

- **Redis or SQLite:** survives restarts and allows scaling out, but D7 and section 2.2 rule out external stores.
- **Per-room async locks:** would allow `await` inside commands, but nothing in a command needs to wait, and locks can deadlock.
- **Optimistic concurrency with version numbers:** guards against a race that cannot happen in one single-threaded process.
- **Returning live objects from the store:** faster, but a caller that changes a room and then fails before saving would leave a half-changed room.

## Consequences

- Correctness under concurrent events follows from the single-threaded runtime and one simple review rule: no `await` between read and save.
- The store is trivial to fake in tests.
- **Negative:** no horizontal scaling. A future need for more than one process requires a new ADR and a shared store.
- **Negative:** a deploy or crash ends every room. This is the accepted behaviour (D7).
