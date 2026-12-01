# Tic-Tac-Toe Online: Module Architecture

| Field   | Value                                                                                                                                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Version | 1.0                                                                                                                                         |
| Date    | 2026-11-27                                                                                                                                  |
| Status  | Baseline for the build agent                                                                                                                |
| Related | `01-requirements.md`, `02-build-spec-for-ai-agent.md` (section 3 folder layout), `04-engineering-standards.md`, ADRs 0001 to 0012 in `adr/` |

This document defines the modules of the app, what each one is responsible for, what it may depend on, and the public interface it exposes. The folder layout itself is in section 3 of the build spec. This document adds the rules that the layout does not express: dependency direction, module boundaries, and state ownership.

---

## 1. Principles

1. **Rules are pure and separate from transport.** Game rules and timer math do not know about Socket.IO, storage or the clock. They receive what they need as arguments.
2. **One owner for each piece of state.** Room state is owned by `roomStore`. Game rules are owned by `game/rules.ts`. The client never owns game state; it only displays what the server sends (ADR 0004).
3. **Transport is a thin layer.** Socket handlers translate events into service calls and service results into events. They contain no game logic.
4. **Time and randomness are injected.** Any module that needs the current time or random values receives them as a dependency. This makes the inactivity and timer rules testable (ADR 0007).
5. **Dependencies point inward.** Outer modules (socket, UI, entry point) depend on inner modules (services, rules). Inner modules never depend on outer ones.

---

## 2. Layers and Modules

### 2.1 Server

```
           ┌──────────────────────────────┐
  outer    │ index.ts (composition root)  │
           └──────────────┬───────────────┘
                          │ wires
           ┌──────────────▼───────────────┐
           │ socket/handlers, rateLimit   │  transport
           └──────────────┬───────────────┘
                          │ calls
           ┌──────────────▼───────────────┐
           │ room/roomService, sweep      │  application
           └───────┬──────────────┬───────┘
                   │              │
     ┌─────────────▼──┐   ┌───────▼───────┐
     │ room/roomStore │   │ room/timers   │  state and time accounting
     └────────────────┘   └───────────────┘
                   │              │
           ┌───────▼──────────────▼───────┐
           │ game/rules                   │  domain (pure)
           └──────────────┬───────────────┘
                          │
           ┌──────────────▼───────────────┐
  inner    │ shared (types, zod schemas)  │  contracts
           └──────────────────────────────┘
           util/ (roomCode, names) and config.ts are available to all layers
```

### 2.2 Module list

| Module            | Path                                    | Layer            | Responsibility                                                                                                                     |
| ----------------- | --------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Composition root  | `server/src/index.ts`                   | Entry            | Creates the Bun server, attaches Socket.IO, builds the services, starts the sweep. The only place that creates concrete instances. |
| Configuration     | `server/src/config.ts`                  | Support          | Reads environment variables once and exposes typed config.                                                                         |
| Game rules        | `server/src/game/rules.ts`              | Domain           | Win lines, legal move checks, move application, draw detection, first-move alternation. Pure.                                      |
| Room store        | `server/src/room/roomStore.ts`          | State            | Holds the in-memory `Map`s for rooms and sessions. The only module that reads or writes them.                                      |
| Timers            | `server/src/room/timers.ts`             | Domain           | Computes per-player and combined time from connect and disconnect timestamps. Pure.                                                |
| Room service      | `server/src/room/roomService.ts`        | Application      | Create, join, resume, move, restart, leave, and disconnect. Returns results; emits domain events through an injected sink.         |
| Sweep             | `server/src/room/sweep.ts`              | Application      | Periodic inactivity removal and countdown catch-up (section 7.7 of the build spec).                                                |
| Socket handlers   | `server/src/socket/handlers.ts`         | Transport        | Maps Socket.IO events to service calls, validates payloads, sends acknowledgements, and broadcasts domain events.                  |
| Rate limiter      | `server/src/socket/rateLimit.ts`        | Transport        | In-memory per-socket limits (NFR-06). Takes the clock as an argument.                                                              |
| Room code         | `server/src/util/roomCode.ts`           | Support          | Generates codes from the allowed alphabet and checks their format (A9).                                                            |
| Names             | `server/src/util/names.ts`              | Support          | Trims and validates display names (A10).                                                                                           |
| Shared protocol   | `shared/protocol.ts`                    | Contract         | Types and zod schemas for every event, payload, `RoomView` and error code. Used by server and client.                              |
| Client socket     | `client/src/lib/socket.ts`              | Client transport | Socket.IO connection, reconnection, and typed send and receive helpers.                                                            |
| Client activity   | `client/src/lib/activity.ts`            | Client transport | Listens for user input on the page and sends `room:activity` at most once every 15 seconds (8.7).                                  |
| Client session    | `client/src/lib/session.ts`             | Client support   | Reads and writes `localStorage` for session tokens and the last name.                                                              |
| Client room state | `client/src/state/roomStore.ts`         | Client state     | Holds the latest `RoomView`. Updated only from `room:state` and closure events.                                                    |
| Pages             | `client/src/pages/Home.tsx`, `Room.tsx` | Client UI        | Screen-level components. Call the socket helpers and read from client state.                                                       |
| Components        | `client/src/components/*`               | Client UI        | Presentational components. Receive data as props.                                                                                  |

**Proposed addition (client):** a `client/src/hooks/` folder with `useRoom.ts` (subscribes to client state) and `useCountdown.ts` (derives the countdown from `nextGameAt` and the server offset). The build spec does not list it; the build agent may add it if the pages get large, and must record the change.

**Recorded change (WI-98):** `client/src/hooks/useCountdown.ts` was added. It derives the seconds left from a server deadline and the server clock offset. `useRoom.ts` was not added: the room page reads `state/roomStore.ts` through its existing hooks.

**Recorded change (WI-101):** `client/src/hooks/useInactivityWarning.ts` was added. It decides when the inactivity warning shows (8.3), from the server deadline and the connection state, and hides it after the player acts. `lib/activity.ts` is the reporter from 8.7. `components/InactivityWarning.tsx` and `components/ClosedScreen.tsx` are presentational. `App.tsx` now shows `RoomPage` (it was a placeholder) and the closed screen on `room:closed` with reason `inactive`.

### 2.3 Client modules at a glance

- Pages and components are the only modules that render UI.
- Pages may read client state and call `lib/` helpers.
- Components receive props and do not import `lib/socket.ts` or `state/roomStore.ts`. This keeps them testable with React Testing Library (ADR 0008, ADR 0011).
- Only `lib/socket.ts` talks to Socket.IO.

---

## 3. Allowed Dependencies

Read the table as "row module may import column module". A blank cell means the import is forbidden.

| From \ To        | shared          | util | config | game/rules | room/timers | room/roomStore | room/roomService | room/sweep | socket/*      | Socket.IO / Bun APIs                             |
| ---------------- | --------------- | ---- | ------ | ---------- | ----------- | -------------- | ---------------- | ---------- | ------------- | ------------------------------------------------ |
| index.ts         | ✔               | ✔    | ✔      |            |             | ✔              | ✔                | ✔          | ✔             | ✔                                                |
| socket/handlers  | ✔               | ✔    | ✔      |            |             |                | ✔                |            | ✔ (rateLimit) | ✔                                                |
| socket/rateLimit | ✔               |      |        |            |             |                |                  |            |               |                                                  |
| room/sweep       | ✔               |      | ✔      |            |             | ✔              | ✔                |            |               |                                                  |
| room/roomService | ✔               | ✔    | ✔      | ✔          | ✔           | ✔              |                  |            |               |                                                  |
| room/roomStore   | ✔               |      |        |            |             |                |                  |            |               |                                                  |
| room/timers      | ✔               |      |        |            |             |                |                  |            |               |                                                  |
| game/rules       | ✔               |      |        |            |             |                |                  |            |               |                                                  |
| util/*           | ✔               |      |        |            |             |                |                  |            |               |                                                  |
| config.ts        |                 |      |        |            |             |                |                  |            |               |                                                  |
| shared/protocol  |                 |      |        |            |             |                |                  |            |               |                                                  |
| client/*         | ✔ (shared only) |      |        |            |             |                |                  |            |               | client only: `socket.io-client`, React, Tailwind |

Client rules:

- The client may import from `shared/` only. It must never import from `server/`.
- Components may import from `shared/` for types, but not from `lib/socket.ts` or `state/roomStore.ts`.

**Forbidden dependencies, stated explicitly:**

- `game/rules.ts` must not import anything except `shared/`.
- `roomService.ts` must not import `socket.io`, Bun APIs or `Date.now`/`Math.random` directly. It receives a clock and a random source through its constructor.
- `roomStore.ts` is the only module that holds the `Map`s. No other module keeps room data in a module-level variable.
- Socket handlers must not call `roomStore` directly. They go through `roomService`.
- No module may import `index.ts`.
- No module may read `process.env` except `config.ts`.

---

## 4. Public Interfaces

Each module exposes the functions below. Names and argument shapes are the contract for the build agent. Return values use a `Result` type: `{ ok: true, value } | { ok: false, error: ErrorCode }`, where `ErrorCode` is defined in `shared/protocol.ts`.

### 4.1 `game/rules.ts`

```ts
export const WIN_LINES: readonly [number, number, number][];
export function legalMove(
  state: { board: Board; turn: Mark; status: GameStatus },
  index: number,
  mark: Mark,
): ErrorCode | null; // null = legal
export function applyMove(
  board: Board,
  index: number,
  mark: Mark,
): {
  board: Board;
  winner: Mark | null;
  winningLine: [number, number, number] | null;
  draw: boolean;
};
export function nextFirstMark(previous: Mark): Mark; // A1
```

### 4.2 `room/timers.ts`

```ts
export function totalMs(
  player: { timeAccumulatedMs: number; connectedSince: number | null },
  now: number,
): number;
export function closeInterval(player: Player, now: number): Player; // returns new player with accumulated time
export function combinedMs(a: number, b: number): number; // A3
```

### 4.3 `room/roomStore.ts`

```ts
export interface RoomStore {
  getRoom(code: string): Room | undefined;
  saveRoom(room: Room): void;
  deleteRoom(code: string): void;
  listRooms(): Room[]; // used by sweep
  codeExists(code: string): boolean;
  getSession(token: string): { code: string; seat: Seat } | undefined;
  saveSession(token: string, value: { code: string; seat: Seat }): void;
  deleteSession(token: string): void;
}
export function createRoomStore(): RoomStore;
```

Storage holds copies, not references, so a caller that changes a room object without calling `saveRoom` does not change stored state. This is enforced by the store returning clones.

### 4.4 `room/roomService.ts`

The service takes its dependencies in the constructor. It does not hold references to sockets.

```ts
export interface RoomEvents {
  // event sink, implemented by socket/handlers
  roomChanged(code: string): void; // handler sends room:state to every socket in the room
  opponentLeft(code: string, name: string): void;
  opponentDisconnected(code: string, name: string): void;
  opponentReconnected(code: string, name: string): void;
  roomClosed(code: string, reason: "inactive" | "empty"): void;
}

export interface RoomServiceDeps {
  store: RoomStore;
  now: () => number; // injected clock
  randomInt: (max: number) => number; // injected random source
  randomToken: () => string; // 32 random bytes, base64url
  events: RoomEvents;
  config: { roomInactivityMs: number; nextGameDelayMs: number; startDelayMs: number };
}

export function createRoomService(deps: RoomServiceDeps): RoomService;

export interface RoomService {
  createRoom(input: {
    name: string;
    socketId: string;
  }): Result<{ code: string; seat: "A"; sessionToken: string }>;
  joinRoom(input: {
    code: string;
    name: string;
    socketId: string;
  }): Result<{ code: string; seat: Seat; sessionToken: string }>;
  resumeRoom(input: {
    code: string;
    sessionToken: string;
    socketId: string;
  }): Result<{ code: string; seat: Seat }>;
  applyMove(input: { socketId: string; index: number }): Result<null>;
  leaveRoom(input: { socketId: string }): Result<null>;
  handleDisconnect(input: { socketId: string }): void;
  recordActivity(input: { socketId: string }): void; // updates lastActivityAt (D11)
  viewFor(code: string, seat: Seat): RoomView | undefined; // per-viewer view, never includes tokens
  runDueTasks(): void; // next-game restarts (7.5), called by sweep
  removeInactiveRooms(): void; // inactivity removal (7.7), called by sweep
}
```

Rules for the service:

- A socket is mapped to its room and seat by `socketId` through a `socketId → { code, seat }` map kept in `roomService` (not in `roomStore`). When a socket disconnects, the mapping is removed.
- Each public method runs synchronously against the store. Nothing inside a method may `await` between reading and writing a room (ADR 0003).
- The service calls `events.*` after the store is saved. Handlers never receive events for a state that was not saved.

### 4.5 `room/sweep.ts`

```ts
export function startSweep(deps: { service: RoomService; intervalMs: number }): { stop(): void };
```

The sweep calls `service.runDueTasks()` and `service.removeInactiveRooms()` on each tick.

### 4.6 `socket/handlers.ts`

```ts
export function registerHandlers(
  io: Server,
  deps: { service: RoomService; limiter: RateLimiter; events: RoomEvents },
): void;
```

- Validates every payload with the zod schemas in `shared/protocol.ts`. An invalid payload returns `INVALID_PAYLOAD` and calls no service method.
- Acknowledges each event with the service result, mapped to the wire format in the build spec (6.2).
- Implements `RoomEvents`: it maps each event to `io.to(room).emit(...)` or per-socket emits. `roomChanged` builds a `RoomView` for each socket with `service.viewFor` and emits it.
- `room:activity` calls `service.recordActivity` and does not send an acknowledgement.

### 4.7 `socket/rateLimit.ts`

```ts
export interface RateLimiter {
  allow(key: string, action: "join" | "move" | "activity"): boolean;
  forget(key: string): void; // called on disconnect
}
export function createRateLimiter(deps: { now: () => number; joinLimit: number }): RateLimiter;
```

### 4.8 `util/roomCode.ts` and `util/names.ts`

```ts
export function generateRoomCode(randomInt: (max: number) => number): string; // A9 alphabet
export function isValidRoomCode(code: string): boolean; // ^[A-HJ-NP-Z2-9]{6}$
export function normaliseName(raw: string): Result<string>; // trim, 1 to 20 chars (A10)
```

### 4.9 Client: `lib/socket.ts`

```ts
export function connect(): void;
export function createRoom(name: string): Promise<CreateRoomResult>;
export function joinRoom(code: string, name: string): Promise<JoinRoomResult>;
export function resumeRoom(code: string, sessionToken: string): Promise<ResumeResult>;
export function sendMove(index: number): Promise<MoveResult>;
export function leaveRoom(): Promise<void>;
export function onRoomState(handler: (view: RoomView) => void): () => void;
export function onRoomClosed(handler: (reason: "inactive" | "empty") => void): () => void;
export function onConnectionChange(handler: (connected: boolean) => void): () => void;
```

Each function returns the typed result from `shared/protocol.ts`. Components never call Socket.IO directly.

### 4.10 Client: `state/roomStore.ts`

```ts
export function useRoomState(): RoomView | null;
export function setRoomView(view: RoomView): void; // only lib/socket.ts calls this
export function clearRoom(): void;
```

### 4.11 Client: components

Components take props only.

| Component     | Props (summary)                                                                 |
| ------------- | ------------------------------------------------------------------------------- |
| `Board`       | `board: Board \| null`, `enabled: boolean`, `winningLine`, `onCellClick(index)` |
| `Cell`        | `value`, `index`, `disabled`, `isWinning`, `onClick`                            |
| `PlayerPanel` | `player` (name, mark, wins, timer ms, running), `isActive`                      |
| `TurnBanner`  | `phase`, `turn`, `you`, `opponent`, `winner`, `pausedFor`, `nextGameInSeconds`  |
| `Scorecard`   | `scores` from `RoomView`                                                        |
| `TotalTimer`  | `combinedMs`, `running`                                                         |
| `Countdown`   | `targetMs` (already adjusted for server offset)                                 |
| `CopyCode`    | `code`                                                                          |

---

## 5. State Ownership

| State                                           | Owner                                        | Read by                            | Changed by                                             |
| ----------------------------------------------- | -------------------------------------------- | ---------------------------------- | ------------------------------------------------------ |
| Rooms, seats, board, turn, phase, scores, draws | `room/roomStore.ts`                          | `roomService`, `sweep`             | `roomService` only                                     |
| Session tokens                                  | `room/roomStore.ts`                          | `roomService`                      | `roomService` only                                     |
| `socketId → { code, seat }`                     | `room/roomService.ts`                        | `roomService`                      | `roomService` only                                     |
| Per-socket rate counters                        | `socket/rateLimit.ts`                        | `handlers`                         | `handlers` (via `allow`, `forget`)                     |
| Time accumulated per player                     | `room/roomStore.ts` (on the `Player`)        | `timers.ts`                        | `roomService` through `timers.ts`                      |
| Next-game timer handle                          | `room/roomService.ts`                        | `roomService`                      | `roomService`                                          |
| Server clock offset                             | `client/src/lib/socket.ts`                   | Timers and countdown in components | `lib/socket.ts` on each `room:state`                   |
| Latest room view                                | `client/src/state/roomStore.ts`              | Pages                              | `lib/socket.ts` only                                   |
| Session token in browser                        | `client/src/lib/session.ts` (`localStorage`) | `lib/socket.ts`                    | `lib/socket.ts` and pages when a seat is taken or left |

---

## 6. Example Flow: a player makes a move

1. `components/Board` calls `onCellClick(4)`.
2. The page calls `lib/socket.sendMove(4)`.
3. `lib/socket.ts` emits `game:move { index: 4 }` with an acknowledgement.
4. `socket/handlers` validates the payload with zod. It calls `limiter.allow(socket.id, "move")`. If allowed, it calls `service.applyMove({ socketId, index: 4 })`.
5. `roomService.applyMove` maps the socket to its room and seat, calls `game/rules.legalMove`, then `game/rules.applyMove`. It updates the room through `roomStore.saveRoom`, sets `lastActivityAt` (D11), and calls `events.roomChanged(code)`.
6. `socket/handlers` builds a `RoomView` for each socket in the room with `service.viewFor` and emits `room:state`. It returns `{ ok: true }` to the caller.
7. `lib/socket.ts` calls `setRoomView` for each received view. Pages and components re-render.

No step in this flow touches storage or Socket.IO except the step that owns them.

---

## 7. Enforcement

The rules in section 3 are only useful if they are checked. The build agent must set up the following:

- **Import rules:** an ESLint rule (`no-restricted-imports`) or a dependency checker (for example `dependency-cruiser`) that fails the build on any forbidden import in section 3. Add it in milestone M0.
- **Banned globals:** a lint rule that flags `Date.now`, `Math.random`, `process.env` and `setTimeout` in `game/`, `room/roomService.ts` and `room/timers.ts`. Those modules receive these through their dependencies. Exceptions are allowed only in `index.ts` and `config.ts`.
- **Test for the boundary:** one unit test that imports `game/rules.ts` and `room/timers.ts` with no mocks, proving they run without a server or storage.
- **Review check:** every pull request is checked against section 3 and section 5. Any new module must be added to section 2.2 in the same change.

---

## 8. Changing this architecture

- Adding a module, changing a dependency in section 3, or moving state out of its owner in section 5 requires an ADR. Record it under `docs/adr/` with the next number.
- Adding or removing a public function in sections 4.1 to 4.11 is a contract change. Update the function in the same change and list it in the pull request.

---

## 9. Traceability

| Area                     | Requirements                   | Build spec    | ADR        |
| ------------------------ | ------------------------------ | ------------- | ---------- |
| Game rules               | FR-12 to FR-20                 | 4.2, 7.3      | 0005       |
| Room lifecycle           | FR-02 to FR-09, FR-46 to FR-49 | 7.1, 7.2, 7.6 | 0003       |
| Reconnect and resume     | FR-30 to FR-34                 | 7.4           | 0003, 0005 |
| Inactivity               | FR-48, FR-50, FR-51            | 5.2, 7.7, 8.7 | 0004       |
| Timers                   | FR-41 to FR-45                 | 7.8           | 0005       |
| Transport and validation | NFR-06, section 9              | 6, 9          | 0001       |
| Client structure         | NFR-03, NFR-04, NFR-05         | 8             | 0002       |
| Testing seams            | NFR-10                         | 11, 12        | 0006       |
