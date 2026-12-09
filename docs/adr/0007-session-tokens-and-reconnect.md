# ADR 0007: Session tokens and reconnect

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** cross-cutting (server and web client)
- **Sources:** `01-requirements.md` D4, D9, D10, A8, A13, FR-50 to FR-55, NFR-03; AC-06, AC-07

## Context

There are no accounts (D4). A player who refreshes the page or loses the network must get back to the same seat with no action (FR-50), and the seat is held for as long as the room exists (A13). A Socket.IO connection id changes on every reconnect, so it cannot identify a player. Someone who guesses or copies an identifier must not be able to take another player's seat (FR-55, NFR-03).

## Decision

### Tokens

1. When a seat is taken (`room:create`, `room:join`), the server creates a **session token**: 32 random bytes from the injected `randomToken` (ADR 0004), base64url-encoded (43 characters, 256 bits).
2. The token is stored on the seat and in the store's token index (ADR 0005). It is sent to the browser **once**, in the command's acknowledgement. It never appears in a `RoomView` or a log line.
3. A token is valid while its seat is occupied by the same player. It becomes invalid when the player leaves (A8) or the room is deleted. A freed seat that someone else takes gets a new token.
4. Tokens are compared only through the index lookup. They are never sent in a URL.

### Browser storage

5. After a successful create or join, the browser stores `{ code, token, name }` under one `sessionStorage` key, `ttt.online` (FR-50). `sessionStorage` survives a refresh in the same tab and is cleared when the tab closes. No cookies or `localStorage` are used for online play.
6. The browser removes the key when the player leaves, when a resume returns `ROOM_CLOSED`, and when a fresh join after `SESSION_INVALID` fails.

### Reconnect

7. Socket.IO's built-in reconnection is on, with its default backoff. Every time the socket connects (first load or reconnect) and `ttt.online` is present, the browser sends `room:resume { code, token }` before any other command.
8. The server handles `room:resume`:
   - no room with that code → `ROOM_CLOSED`. The browser shows "This room has closed" and a link home (FR-54, AC-07).
   - room exists, but the token holds no seat in it → `SESSION_INVALID`. The browser removes the stored token and sends `room:join { code, name }` with the stored name, as a fresh join (FR-55). That join returns success, `ROOM_FULL` or `ROOM_NOT_FOUND` like any other join (A6, A7).
   - token holds a seat → the connection is bound to that seat, the seat becomes connected, and the acknowledgement carries the full view. Everyone in the room gets a new `room:state` (FR-52).
9. **One live connection per seat.** If the seat already has a live connection (for example the tab was duplicated, which copies `sessionStorage`), the newer connection wins. The older one receives `room:closed { reason: "superseded" }` and is disconnected.

### Disconnect detection

10. A seat becomes disconnected when its bound socket fires `disconnect`. Closing a tab disconnects at once. A silent network drop is detected by Socket.IO's heartbeat, which the server configures as `pingInterval: 10000` and `pingTimeout: 10000`, so it is noticed within about 20 seconds.
11. While an occupied seat is disconnected, the room is paused (ADR 0011). The seat, its token and its scores are kept for as long as the room exists (A13).

## Alternatives considered

- **Connection id as identity:** changes on every reconnect, so a refresh would lose the seat.
- **`localStorage`:** survives closing the tab, but FR-50 names `sessionStorage`, and with `localStorage` two tabs of one browser would fight over one seat.
- **Cookies:** sent with every HTTP request, bring CSRF concerns, and NFR-03 does not need them.
- **Signed tokens (JWT) with no server state:** the server holds the room in memory anyway, so a lookup is simpler, and a lookup can be revoked by deleting the entry.
- **Name and code as identity:** anyone who knows both could take the seat.

## Consequences

- A refresh or a short network drop restores the seat with no user action (AC-06).
- A stale or wrong token never takes a seat. At most it becomes a normal join (FR-55).
- After a server restart every resume returns `ROOM_CLOSED`, which matches D7.
- **Negative:** closing the tab loses the token. Their seat stays occupied and disconnected, so a normal join with the code gets `ROOM_FULL`. The other player stays paused until they press Leave room or also go away. This follows FR-50, FR-51 and D10 as written. **Open point for the product owner:** a "free the seat after N minutes disconnected" rule would change this. It needs a requirement change and a new ADR.
- **Negative:** a network drop can take up to about 20 seconds to show as a pause on the other screen. A closed tab shows at once.
