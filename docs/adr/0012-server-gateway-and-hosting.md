# ADR 0012: Server: Socket.IO gateway, configuration and static hosting

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `apps/server` (gateway, configuration, HTTP)
- **Sources:** `01-requirements.md` D3, D7, FR-07, FR-16, FR-50, FR-55, NFR-01, NFR-02, NFR-03, NFR-05

## Context

The room service (ADR 0011) knows nothing about sockets. Something has to connect it to the network: validate every payload (NFR-03), apply per-connection rate limits (NFR-03), remember which connection holds which seat, and send views. NFR-05 requires one process that serves both the built client and the Socket.IO endpoint, configured only by environment variables.

## Decision

### Code layout (`apps/server/src/`)

| File | Role |
|---|---|
| `main.ts` | **Composition root.** Reads the configuration, creates the real ports (ADR 0004), the store, the service, the gateway, the ticker (ADR 0013) and the HTTP server, and starts listening. The only file that wires real implementations together. |
| `config.ts` | Parses environment variables with a zod schema into a typed `Config`. The **only** file that reads `process.env` / `Bun.env`. An invalid value stops the process at start-up with a clear message. |
| `gateway/socketGateway.ts` | Socket.IO event handlers. |
| `gateway/rateLimiter.ts` | Per-connection sliding-window limiter, using the injected clock. |
| `http/httpHandler.ts` | Static files, `GET /healthz`, and the test routes (ADR 0016). |

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP and Socket.IO port. |
| `WEB_DIST_DIR` | `../web/dist`, resolved from the server's own directory | Built web client to serve. |
| `REMATCH_COUNTDOWN_MS` | `DEFAULT_REMATCH_COUNTDOWN_MS` (5000) from `@ttt/shared` | A1. |
| `ROOM_EMPTY_TTL_MS` | `1800000` | D10, 30 minutes. |
| `TICK_INTERVAL_MS` | `250` | ADR 0013. |
| `TEST_CONTROLS` | unset | `1` enables the test routes and the `ManualClock` (ADR 0016). The process **refuses to start** if `TEST_CONTROLS=1` and `NODE_ENV=production`. |
| `TEST_CLOCK` | `follow` | The `ManualClock` mode (ADR 0004): `follow` or `frozen`. Accepted only with `TEST_CONTROLS=1`; otherwise start-up fails. |

`.env.example` lists every variable with its default. No secrets are needed.

### Gateway rules

1. **One seat per connection.** The gateway keeps `Map<socketId, { code, seat }>`. It is set by a successful create, join or resume, and cleared by leave or disconnect.
2. **Every handler follows the same steps:** check the acknowledgement callback is a function (otherwise ignore the event); check the rate limit; parse the payload with the shared schema (`INVALID_PAYLOAD` on failure); look up the connection's seat when the command needs one (`NOT_SEATED`); call one `roomService` method; acknowledge with its result. An exception is caught, logged with the room code but no token, and acknowledged as `INTERNAL`.
3. **Publishing.** `publish(code, room)` from the service sends `room:state` with `toView(room, seat, now)` to the socket bound to each connected seat. The gateway also joins each socket to a Socket.IO room named by the room code, used only to find the sockets.
4. **Disconnect.** On `disconnect`, if the socket holds a seat, the gateway calls `roomService.disconnect`.
5. **Superseded connection** (ADR 0007): on a successful resume for a seat that is bound to another live socket, the gateway sends `room:closed { reason: "superseded" }` to the old socket, unbinds it and disconnects it.
6. **Protocol version.** A connection whose `auth.protocol` differs from `PROTOCOL_VERSION` is refused in middleware with the error `PROTOCOL_MISMATCH` (ADR 0006).
7. **Rate limits** (NFR-03), per connection, over a sliding window, using the injected clock:
   - `room:create`, `room:join`, `room:resume`, `room:leave` together: 10 per 60 seconds;
   - `game:move`: 10 per 5 seconds.

   An event over the limit is acknowledged with `RATE_LIMITED` and does nothing else. Limits are constants in `rateLimiter.ts`, not configuration.
8. **Socket.IO options:** `pingInterval: 10000`, `pingTimeout: 10000` (ADR 0007), `maxHttpBufferSize: 4096` (no valid payload is larger), and CORS off. The browser is served from the same origin.

### HTTP hosting (NFR-05)

One `Bun.serve` instance on `PORT`:

- `/socket.io/*` → the Socket.IO Bun engine.
- `GET /healthz` → `200 ok`.
- `/__test/*` → test routes, only when `TEST_CONTROLS=1`; otherwise `404`.
- Any other `GET` → the file under `WEB_DIST_DIR` if it exists, with long-lived caching for hashed files in `assets/` and `no-cache` for `index.html`. Otherwise `index.html`, so a refresh on any path loads the app.

In development, Vite serves the client on its own port and proxies `/socket.io` to the server's `PORT`. Both ports come from environment variables.

## Alternatives considered

- **Validation inside the room service:** mixes wire concerns with rules. The service accepts typed, already-validated input.
- **A separate static file server or CDN:** a second process or service, against NFR-05.
- **Rate limit per IP address:** players behind one NAT would share a limit, and NFR-03 asks for per-connection limits. Reconnecting does reset the limit, but each new connection is itself slowed by the handshake.
- **Configurable rate limits:** no requirement asks for it. Constants are simpler and are tested directly.

## Consequences

- Every input is validated before it reaches the rules (NFR-03).
- The gateway can be tested with a real Socket.IO server on a random port and `socket.io-client`, with a fake room service or with the real one and fake ports.
- Deployment is one command, `bun apps/server/dist/main.js`, with the web build next to it.
- **Negative:** one connection that floods the server is limited by the rate limiter, but many connections are not. Protection from distributed abuse is out of scope for v1.
