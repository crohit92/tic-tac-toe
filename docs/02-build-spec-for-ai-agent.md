# Tic-Tac-Toe Online: Technical Build Specification (for AI Agent)

This document is the build brief for an AI coding agent. Read `01-requirements.md` first. Every requirement ID (FR-, NFR-, AC-, D-, A-, OQ-) refers to that document. If this spec and the requirements disagree, the requirements win and the disagreement must be reported, not silently resolved.

---

## 1. Summary

Build a real-time, two-player, web-based tic-tac-toe app. One player creates a room and gets a 6-character code. The second player joins with that code. Both see the same board, take turns, see a scorecard and timers, and the next game starts automatically 10 seconds after each game ends. Room state is held in server memory (no database). Players are identified by a session token in the browser, so a page refresh can resume the seat. A room is closed after 30 minutes without user activity.

---

## 2. Technology Stack (fixed)

| Layer         | Technology                                                                                                                                                                                      | Notes                                                                                                                                                                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Runtime       | **Bun**                                                                                                                                                                                         | Latest stable. Use `bun` for install, run, test, and build.                                                                                                                                                                                      |
| Language      | **TypeScript**                                                                                                                                                                                  | `strict: true` on client and server.                                                                                                                                                                                                             |
| Real-time     | **Socket.IO** (server and client)                                                                                                                                                               | Server runs on Bun using the Bun engine described in the Socket.IO blog post: https://socket.io/blog/bun-engine/ . Read that post for the exact package and setup. Verify it in milestone M1. If it does not work, stop and report (section 13). |
| State storage | **In-memory** (a `Map` in the server process)                                                                                                                                                   | No Redis, no database (D10).                                                                                                                                                                                                                     |
| Frontend      | **React 18+** with **Vite**                                                                                                                                                                     | Single-page app.                                                                                                                                                                                                                                 |
| Styling       | **Tailwind CSS**                                                                                                                                                                                | No other CSS framework.                                                                                                                                                                                                                          |
| Validation    | **zod** (shared schemas)                                                                                                                                                                        | Used for all socket payloads and HTTP bodies.                                                                                                                                                                                                    |
| Tests         | `bun test` for server and game logic; **Vitest** + **React Testing Library** for client components; **Playwright** for two-browser end-to-end tests (AC-02, AC-07, AC-11, AC-12, AC-17, AC-18). |

Do not add a database or Redis. Do not add user accounts or an authentication library.

---

## 3. Repository Layout

```
tic-tac-toe/
├── docs/                      # requirements and this spec
├── server/
│   ├── src/
│   │   ├── index.ts           # Bun server bootstrap, Socket.IO attach, sweep timers
│   │   ├── config.ts          # env-driven config (port, client origin, timeouts)
│   │   ├── game/
│   │   │   ├── rules.ts       # pure functions: winner, draw, legal move, next first mark
│   │   │   └── rules.test.ts
│   │   ├── room/
│   │   │   ├── roomStore.ts   # the only module that reads or writes the in-memory room Map
│   │   │   ├── roomService.ts # create/join/leave/move/resume/restart business logic
│   │   │   ├── timers.ts      # per-player time accounting
│   │   │   ├── sweep.ts       # inactivity check and auto-restart check (section 7.7, 7.5)
│   │   │   └── roomService.test.ts
│   │   ├── socket/
│   │   │   ├── handlers.ts    # maps socket events to roomService calls
│   │   │   └── rateLimit.ts   # in-memory limiter for join/resume and move (NFR-06)
│   │   └── util/
│   │       ├── roomCode.ts    # code generator (A9)
│   │       └── names.ts       # display-name validation (A10)
│   ├── package.json
│   └── tsconfig.json
├── shared/
│   └── protocol.ts            # zod schemas and TypeScript types shared by client and server
├── client/
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx            # routing between Home and Room
│   │   ├── lib/socket.ts      # socket client, reconnect handling, activity reporting
│   │   ├── lib/activity.ts    # listens for user input and reports activity (section 8.7)
│   │   ├── lib/session.ts     # localStorage read/write for session token and name
│   │   ├── state/roomStore.ts # client state (single source of truth from server events)
│   │   ├── pages/Home.tsx
│   │   ├── pages/Room.tsx
│   │   └── components/
│   │       ├── Board.tsx
│   │       ├── Cell.tsx
│   │       ├── PlayerPanel.tsx   # name, mark, timer, win count, active highlight
│   │       ├── Scorecard.tsx
│   │       ├── TurnBanner.tsx
│   │       ├── Countdown.tsx     # next-game countdown
│   │       ├── TotalTimer.tsx
│   │       └── CopyCode.tsx
│   ├── index.html
│   ├── tailwind.config.ts
│   └── package.json
├── package.json               # bun workspaces: server, client, shared
└── README.md                  # how to run, test, deploy
```

Rules:

- Only `room/roomStore.ts` may read or write the room `Map`. Services and handlers call the store's functions.
- Game rules in `game/rules.ts` are pure (no I/O). They are tested in isolation.
- All socket and HTTP payloads are validated with zod in `shared/protocol.ts`.

---

## 4. Domain Model

### 4.1 Core types (in `shared/protocol.ts`)

```ts
type Mark = "X" | "O";
type Seat = "A" | "B";
type Cell = Mark | null; // board index 0..8, row-major
type Board = Cell[]; // length 9

interface Player {
  seat: Seat;
  name: string; // 1..20 chars (A10)
  mark: Mark | null; // null until second player joins (D1)
  sessionToken: string; // secret, never sent to the other player
  connected: boolean;
  connectedSince: number | null; // epoch ms, set while connected (A2)
  timeAccumulatedMs: number; // closed connection intervals (A2)
  wins: number; // seat-level score (A7)
}

interface Game {
  index: number; // 1-based game number in this room
  board: Board;
  turn: Mark; // whose move it is
  status: "in_progress" | "won" | "draw" | "abandoned";
  winner: Mark | null;
  winningLine: [number, number, number] | null;
  firstMark: Mark; // who opened this game (A1)
}

type RoomPhase =
  | "waiting_for_opponent" // only seat A present
  | "starting" // both present; start delay (OQ-3)
  | "playing"
  | "game_over_countdown" // 10s before next game (D2)
  | "paused_disconnect"; // a player is away (D4)

interface Room {
  code: string; // 6 chars (A9)
  createdAt: number;
  lastActivityAt: number; // D11, see section 5.1
  phase: RoomPhase;
  phaseBeforePause: RoomPhase | null; // restored on resume (7.4)
  players: { A: Player | null; B: Player | null };
  game: Game | null;
  draws: number; // D7
  gamesCompleted: number; // wins + draws, FR-38
  nextGameAt: number | null; // epoch ms when the countdown ends (FR-25)
  pausedFor: Seat | null; // which seat we are waiting on (FR-31)
}
```

`sessionToken` must never be included in broadcasts to the other player. Each socket receives a **per-viewer view** of the room (section 6.4).

### 4.2 Game rules (`game/rules.ts`)

- `WIN_LINES`: the 8 standard lines (3 rows, 3 columns, 2 diagonals).
- `legalMove(board, index, mark, turn, status)`: legal only if status is `in_progress`, `mark === turn`, `board[index] === null`, and `0 <= index <= 8`.
- `applyMove(...)`: returns the new board and computes `won`, `draw`, or continue.
- Draw = board full and no winner.
- `nextFirstMark(prevFirstMark)`: implements **A1** (alternate). Default: `prevFirstMark === "X" ? "O" : "X"`. Keep this as a single function so it can be changed (OQ-1).
- The `turn` of a new game is `firstMark`.

### 4.3 Random mark assignment (D1)

When seat B joins, decide at random which seat gets X (`Math.random() < 0.5 ? "A" : "B"`). That seat's player is X and the other seat is O. Game 1 always has `firstMark = X`, so the random X holder moves first (D1). Put this in one function with a unit test.

---

## 5. State Storage Design (in memory)

### 5.1 Storage

- `roomStore.ts` holds `rooms: Map<string, Room>` (keyed by room code) and `sessions: Map<string, { code: string; seat: Seat }>` (keyed by session token).
- Rooms and sessions are not persisted. A server restart ends all rooms (D6). Clients handle this as in 7.4 (resume fails with `ROOM_NOT_FOUND`).
- All room operations in `roomService` are **synchronous** between reading and writing the `Map` (no `await` in the middle of a read-modify-write). JavaScript runs one task at a time, so this prevents two moves racing without any lock. Any future change that adds an `await` inside a mutation must add a per-room mutex first.
- The join-rate limiter is an in-memory map of `socket.id` to `{ count, windowStart }`. Clear entries when their socket disconnects.

### 5.2 Inactivity and removal (D11, A4)

- `room.lastActivityAt` is the single clock for inactivity. It is updated when:
  - A connected player sends `room:activity` (see 6.2), or performs a join, resume, create, or move.
  - The **last** connected socket in the room disconnects. This sets `lastActivityAt = now`, so the 30-minute period starts from that moment.
  - A disconnect when another player is still connected does **not** update it. The remaining player must still be active.
- A room is removed when `now - lastActivityAt >= ROOM_INACTIVITY_MS` (default 1,800,000 ms). Removal is done by the sweep in 7.7.
- Removal deletes the room and its session tokens, and notifies any connected sockets with `room:closed { reason: "inactive" }`.
- When both seats are empty through `room:leave` (A5), the room is deleted immediately.

---

## 6. Real-Time Protocol

### 6.1 Transport

- Socket.IO on the same origin as the HTTP server. Path `/socket.io`.
- Single namespace `/`.
- Server validates every event with zod. Invalid payloads return an `error` ack with code `INVALID_PAYLOAD` and do not change state.
- `maxHttpBufferSize: 10_000`.

### 6.2 Client to server events (with ack callbacks)

| Event           | Payload                  | Ack success                                   | Ack error codes                                                                                  |
| --------------- | ------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `room:create`   | `{ name }`               | `{ ok: true, code, seat: "A", sessionToken }` | `INVALID_NAME`                                                                                   |
| `room:join`     | `{ code, name }`         | `{ ok: true, code, seat, sessionToken }`      | `INVALID_NAME`, `INVALID_CODE_FORMAT`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `RATE_LIMITED`             |
| `room:resume`   | `{ code, sessionToken }` | `{ ok: true, code, seat }`                    | `SESSION_INVALID`, `ROOM_NOT_FOUND`, `RATE_LIMITED`                                              |
| `game:move`     | `{ index }`              | `{ ok: true }`                                | `NOT_IN_ROOM`, `NOT_YOUR_TURN`, `CELL_TAKEN`, `GAME_NOT_ACTIVE`, `OPPONENT_AWAY`, `RATE_LIMITED` |
| `room:leave`    | `{}`                     | `{ ok: true }`                                | `NOT_IN_ROOM`                                                                                    |
| `room:activity` | `{}`                     | none (fire and forget)                        | none. Ignored if the socket is not in a room.                                                    |

Rules:

- `room:join` and `room:resume` are rate limited to 10 per 60 s per socket (NFR-06). `game:move` is limited to 20 per second per socket.
- `room:activity` is accepted at most once every 10 seconds per socket. Extra calls are ignored without an error. It is sent by the client only in response to real user input (section 8.7).
- A socket is associated with one room and seat after `room:create`, `room:join`, or `room:resume`. Store the association in `socket.data`.
- `game:move` is rejected with `OPPONENT_AWAY` when `phase === "paused_disconnect"` (FR-30).
- Any unexpected server failure is acknowledged with `INTERNAL_ERROR`, which every error ack may carry. The client shows the server-unavailable text from section 9 of the requirements. The server logs only the event name and the error's class, never a display name or session token (section 9 below).

### 6.3 Server to client events

| Event                        | When                                            | Payload                             |
| ---------------------------- | ----------------------------------------------- | ----------------------------------- |
| `room:state`                 | After every change, to every socket in the room | Per-viewer `RoomView` (section 6.4) |
| `room:opponent_left`         | Seat leaves (A5)                                | `{ name }`                          |
| `room:opponent_disconnected` | Seat's last socket drops (FR-30)                | `{ name }`                          |
| `room:opponent_reconnected`  | Seat returns                                    | `{ name }`                          |
| `room:closed`                | Room deleted                                    | `{ reason: "inactive" \| "empty" }` |

The countdown is not a separate event. The client derives it from `nextGameAt` in `room:state` (server clock offset handled as in 6.5).

### 6.4 `RoomView` (what a client receives)

```ts
interface RoomView {
  code: string;
  phase: RoomPhase;
  you: { seat: Seat; name: string; mark: Mark | null };
  opponent: { seat: Seat; name: string; mark: Mark | null; connected: boolean } | null;
  board: Board | null; // null until game 1 starts
  turn: Mark | null;
  gameStatus: "in_progress" | "won" | "draw" | "abandoned" | null;
  winner: Mark | null;
  winningLine: [number, number, number] | null;
  scores: {
    A: { name: string | null; mark: Mark | null; wins: number };
    B: { name: string | null; mark: Mark | null; wins: number };
    draws: number;
    gamesCompleted: number;
  };
  timers: {
    A: { totalMs: number; running: boolean };
    B: { totalMs: number; running: boolean };
    combinedMs: number; // A + B (A3)
    serverNow: number; // for client clock sync
  };
  nextGameAt: number | null;
  pausedFor: { seat: Seat; name: string } | null;
  inactivityDeadline: number; // epoch ms: lastActivityAt + ROOM_INACTIVITY_MS, shown as a warning (8.3)
}
```

The view must never contain `sessionToken` of either player.

### 6.5 Clock handling

- Client computes `serverOffset = serverNow - Date.now()` on each `room:state`.
- Timers displayed as `totalMs + (running ? serverNow_now - lastSync : 0)`, recomputed every 1 second. Using the server offset means both devices show the same numbers.
- Countdown displayed as `ceil((nextGameAt - (Date.now() + serverOffset)) / 1000)`.
- The inactivity warning uses `inactivityDeadline` the same way.

---

## 7. Behaviour Specifications

### 7.1 Create room (FR-02)

1. Validate name (A10): trim; 1 to 20 chars; else `INVALID_NAME`.
2. Generate a code (A9): 6 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` using `crypto.getRandomValues`. Retry if the code already exists in the `Map`.
3. Create room with seat A, `phase = waiting_for_opponent`, `lastActivityAt = now`.
4. Create session token (32 random bytes, base64url) and store it in `sessions`.
5. Return ack with code, seat A, and token. Client stores token and code.

### 7.2 Join room (FR-04 to FR-07)

1. Rate limit check (NFR-06). Else `RATE_LIMITED`.
2. Normalise code to uppercase. Check format `^[A-HJ-NP-Z2-9]{6}$`. Else `INVALID_CODE_FORMAT`.
3. Load room. None: `ROOM_NOT_FOUND`.
4. If both seats are taken: `ROOM_FULL`.
5. Take the free seat. If the free seat is B and the room was `waiting_for_opponent`:
   - Assign marks randomly (section 4.3). Set `game = newGame(firstMark = X)`.
   - Set `phase = starting`. After `START_DELAY_MS` (default 3000, OQ-3), set `phase = playing`.
   - Start the joiner's timer (A2). Start the creator's timer if it is not already running.
6. Set `lastActivityAt = now`. Return ack. Broadcast `room:state`.

### 7.3 Playing a game (FR-12 to FR-20)

On `game:move { index }`:

1. Load socket's room and seat. Missing: `NOT_IN_ROOM`.
2. If `phase === paused_disconnect`: `OPPONENT_AWAY`.
3. If `phase !== playing`: `GAME_NOT_ACTIVE` (includes `starting`, `game_over_countdown`).
4. Check legality (rules.ts): `NOT_YOUR_TURN` (mark !== turn), `CELL_TAKEN`.
5. Apply move. Set `lastActivityAt = now`.
6. If winner: `status = won`, `winningLine` set, increment the winner's seat `wins`, `gamesCompleted++`, `phase = game_over_countdown`, `nextGameAt = now + NEXT_GAME_DELAY_MS`.
7. If draw: `status = draw`, `draws++`, `gamesCompleted++`, same phase change.
8. Otherwise switch `turn`.
9. Broadcast `room:state`.

### 7.4 Disconnect and reconnect (FR-30 to FR-34)

On socket `disconnect`:

1. Load room from `socket.data`. If none, stop.
2. Close the player's time interval: `timeAccumulatedMs += now - connectedSince` (A2). Set `connected = false`, `connectedSince = null`.
3. If the seat has no other connected socket:
   - If `phase` is `playing`, `starting`, or `game_over_countdown`: set `phaseBeforePause = phase`, `phase = paused_disconnect`, `pausedFor = seat`. Cancel any pending next-game timer. (D4: game waits indefinitely.)
   - Broadcast `room:opponent_disconnected`.
4. If no player is now connected: set `lastActivityAt = now` (D11).
5. Save and broadcast `room:state`.

On `room:resume { code, sessionToken }`:

1. Look up `sessions` by token. Must match `code`. Else `SESSION_INVALID`.
2. Load room. Missing: `ROOM_NOT_FOUND`.
3. Attach socket to seat. Set `connected = true`, `connectedSince = now`. Set `lastActivityAt = now` (page reopened is user activity, FR-50).
4. If `pausedFor === seat` and the opponent is connected: restore `phase = phaseBeforePause`, clear `pausedFor` and `phaseBeforePause`. Do not reset the board.
5. If the countdown had expired while paused, start the next game immediately (7.5).
6. Broadcast `room:opponent_reconnected` and `room:state`.

Refresh in the browser is a disconnect followed by `room:resume`. The client calls `room:resume` automatically on every (re)connect if it holds a session for a room (FR-32, FR-33).

### 7.5 Auto-restart (FR-25 to FR-29)

- On entering `game_over_countdown`, set `nextGameAt = now + NEXT_GAME_DELAY_MS` (default 10000) and schedule an in-process `setTimeout` for it. The sweep in 7.7 also checks `nextGameAt <= now` for rooms in this phase, so a missed timer is still handled.
- When the timer fires, re-load the room and verify it is still `game_over_countdown` and both players are connected. If not, do nothing (FR-29).
- Start the next game: `index = previous index + 1`, `board` empty, `firstMark = nextFirstMark(previous firstMark)` (A1), `turn = firstMark`, `status = in_progress`. Set `phase = playing`, `nextGameAt = null`.
- Broadcast `room:state`.

### 7.6 Leave room (FR-46, FR-47, A5, A6)

On `room:leave`:

1. Close the player's time interval.
2. Clear the seat (`players[seat] = null`), delete the session token. If a game is in progress, mark it `abandoned` (A6).
3. Broadcast `room:opponent_left { name }` to the other seat.
4. If the other seat is also empty: delete the room and its sessions. Broadcast `room:closed { reason: "empty" }`.
5. Otherwise `phase = waiting_for_opponent` for the remaining player. Scores are kept (A7). Set `lastActivityAt = now`.

### 7.7 Inactivity sweep (FR-48, FR-51, D11, A4)

- `sweep.ts` runs every `SWEEP_INTERVAL_MS` (default 10000) and does two checks on every room:
  1. **Inactivity removal:** if `now - lastActivityAt >= ROOM_INACTIVITY_MS` (default 1,800,000), delete the room and its sessions. Broadcast `room:closed { reason: "inactive" }` to its connected sockets (FR-51).
  2. **Countdown catch-up:** if `phase === game_over_countdown` and `nextGameAt <= now`, run the restart in 7.5.
- Requests for a removed room's code return `ROOM_NOT_FOUND` (FR-49).
- Rooms with a connected player who keeps interacting stay open, even if the other player is disconnected (AC-17).

### 7.8 Timers (FR-41 to FR-45)

- Per player: `totalMs = timeAccumulatedMs + (connected ? now - connectedSince : 0)`.
- `combinedMs = totalMs(A) + totalMs(B)` (A3).
- A player's clock starts when they take a seat and stops when they leave or disconnect (A2). `connectedSince` lives on the server only.
- Refresh keeps the time already spent, because the disconnect closes the interval and the resume opens a new one.

### 7.9 Scorecard (FR-35 to FR-40)

- Scores are per **seat** (A7): `players.A.wins`, `players.B.wins`, `draws`, `gamesCompleted`.
- Names shown are the current names in the seat. If a seat is freed and re-taken, the seat's wins stay (A7).
- Abandoned games are not counted (FR-37).

---

## 8. Client Specification

### 8.1 Screens

| Screen | Route            | Contents                                                                                                                                                   |
| ------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home   | `/`              | Name input; "Create room" button; "Join room" section with code input (uppercase, max 6, trimmed) and Join button.                                         |
| Room   | `/room/:code`    | Room code with Copy button; both player panels; turn banner; board; scorecard; total timer; inactivity warning when close; status text; Leave room button. |
| Closed | (shown in place) | "This room was closed after 30 minutes of inactivity." with a button to return home (FR-51).                                                               |

If a user opens `/room/:code` without a stored session for that code, show a name prompt and then `room:join`. If they have a session, call `room:resume` automatically.

### 8.2 Room screen layout

- **Header:** room code (large), copy button, total timer ("Total time: 12:34").
- **Two player panels** side by side (stacked on phones): name, mark (X or O), personal timer, wins. The **active** player's panel has a 4 px coloured border and the label "Your turn" or "[Name]'s turn" (FR-21 to FR-23). Use text and shape, not only colour.
- **Turn banner** above the board: "**Your turn** (X)" or "**Radha's turn** (O)", or "Waiting for opponent", "Next game in 7…", "Paused: waiting for [name] to reconnect", or "[Name] wins!" / "It's a draw!".
- **Board:** 3x3 grid. Cells are `<button>` elements, at least 44 px tall on mobile (AC-19 in the requirements). Disabled when not the player's turn, when occupied, or when the game is not active. Winning cells get a highlight style and a label for screen readers.
- **Scorecard:** always visible (FR-39). Rows: "[Name A] (X): 2 wins", "[Name B] (O): 1 win", "Draws: 3", "Games played: 6".
- **Footer:** Leave room button (FR-46). Confirms with an inline dialog "Leave this room? The current game will end." before sending `room:leave`.

### 8.3 Visual states

| State                | Board                 | Banner                                                   | Notes                      |
| -------------------- | --------------------- | -------------------------------------------------------- | -------------------------- |
| waiting_for_opponent | Empty, disabled       | "Waiting for opponent. Share code [CODE]."               | Copy code button prominent |
| starting             | Empty, disabled       | "Game 1 starts in 3…"                                    |                            |
| playing              | Active                | "Your turn" or "[Name]'s turn"                           |                            |
| game_over_countdown  | Final board, disabled | "[Name] wins!" or "It's a draw!" then "Next game in 10…" | Winning cells highlighted  |
| paused_disconnect    | Frozen, disabled      | "Paused: waiting for [name] to reconnect"                | Spinner                    |

**Inactivity warning:** when `inactivityDeadline - now <= 5 minutes` and the user is connected, show a non-blocking banner: "This room will close in [m] minutes unless you interact with the page." Any user activity (8.7) hides it.

### 8.4 Session storage

- `localStorage` key `ttt:session:{code}` holds `{ sessionToken, seat, name }`.
- Remove the key on `room:closed` or after a successful `room:leave`.
- Remember the last display name in `localStorage` key `ttt:name` (pre-fills the name input).

### 8.5 Accessibility and responsiveness

- Works from 360 px width upward (A11, AC-19 in requirements). Board cells are at least 44 px tall.
- Board cells have `aria-label` such as "Row 1, column 2, empty" or "Row 1, column 2, X".
- Turn banner uses `role="status"` and `aria-live="polite"`.
- Focus is visible on all interactive elements. Full game playable by keyboard.
- Colour contrast meets WCAG AA (NFR-04).

### 8.6 Error handling

- Show errors from acks using the messages in section 9 of the requirements document.
- On socket disconnect, show "Connection lost. Trying to reconnect…" (Socket.IO auto-reconnect is on). On reconnect, call `room:resume` automatically.
- If `room:resume` returns `ROOM_NOT_FOUND`, show "This room is no longer available." (FR-49) and clear the stored session.

### 8.7 Activity reporting (D11, FR-50)

- `lib/activity.ts` listens for these events on the document: `pointermove`, `pointerdown`, `keydown`, `touchstart`, `wheel`, `scroll`.
- It emits `room:activity` at most once every 15 seconds while the room screen is mounted and the socket is connected. Events in between are ignored.
- The listener must **not** count `visibilitychange`, `focus`, or `blur` events. Minimising the window or switching tabs does not count (FR-50). Use `pointermove` only; do not use timers or `requestAnimationFrame` loops to fake activity.
- When `room:closed` with reason `inactive` is received, show the closed screen (8.1) and remove the session key.

---

## 9. Security and Limits

- Room codes: 6 characters from a 32-character alphabet, about 1 billion combinations. Combined with the join rate limit (NFR-06), guessing is impractical.
- Session tokens: 256-bit random values. Never returned in `RoomView`, never logged, never included in error messages.
- Validate all inputs with zod. Reject extra fields.
- CORS: allow only `CLIENT_ORIGIN` in production. Allow `*` in development only.
- Do not log display names or session tokens. Log room code and event name at info level only.
- Rate limits as in section 6.2.
- In-memory limiter entries are removed on socket disconnect so the map does not grow without bound.

---

## 10. Configuration (environment variables)

| Variable             | Default                 | Purpose                        |
| -------------------- | ----------------------- | ------------------------------ |
| `PORT`               | `3000`                  | HTTP and Socket.IO port        |
| `CLIENT_ORIGIN`      | `http://localhost:5173` | Allowed origin for CORS        |
| `ROOM_INACTIVITY_MS` | `1800000`               | D11, A4: 30 minutes            |
| `SWEEP_INTERVAL_MS`  | `10000`                 | How often the sweep runs (7.7) |
| `NEXT_GAME_DELAY_MS` | `10000`                 | D2                             |
| `START_DELAY_MS`     | `3000`                  | OQ-3                           |
| `JOIN_RATE_LIMIT`    | `10`                    | NFR-06, per 60 s               |

Put defaults in `config.ts`. Read env once at startup.

---

## 11. Local Development

- `bun install` at the root installs all workspaces.
- `bun run dev` starts the server (watch mode) and the client (Vite dev server, proxying `/socket.io` to the server).
- `bun run test` runs unit tests for server and shared, and client component tests.
- `bun run test:e2e` runs Playwright two-browser tests.
- `bun run build` builds the client to `client/dist` and the server to `server/dist`.
- In production, the Bun server serves `client/dist` as static files and the Socket.IO endpoint on the same port. Run `bun start`.

---

## 12. Build Order (milestones)

The agent must complete each milestone, run its tests, and then continue. Stop and report if a milestone fails and cannot be fixed within a reasonable effort.

| M   | Deliverable                                                               | Done when                                                                |
| --- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| M0  | Workspace scaffold; lint and type check passing                           | `bun run typecheck` passes                                               |
| M1  | Socket.IO runs under Bun via the Bun engine; a health check event works   | A test client connects and receives an ack (risk check, section 13)      |
| M2  | `game/rules.ts` with full unit tests                                      | Covers all 8 win lines, draw, illegal moves, first-move alternation (A1) |
| M3  | `roomStore` (in-memory), `roomService` create and join                    | Unit tests for AC-01 to AC-04                                            |
| M4  | Moves, win, draw, auto-restart                                            | Unit tests for AC-05 to AC-09                                            |
| M5  | Disconnect, resume, leave                                                 | Unit tests for AC-11 to AC-14                                            |
| M6  | Inactivity sweep and `room:activity` handling                             | Unit tests for AC-15, AC-16 (server side), AC-17                         |
| M7  | Timers and combined total                                                 | Unit tests for timer accounting (AC-18)                                  |
| M8  | React client: Home, Room, components, session storage, activity reporting | Component tests; visual states in 8.3; activity rules in 8.7             |
| M9  | Playwright two-browser tests                                              | AC-02, AC-07, AC-09, AC-11, AC-12, AC-17 pass                            |
| M10 | Responsive and accessibility pass                                         | AC-19 (mobile layout); keyboard can play a full game                     |
| M11 | Production build and README                                               | `bun run build` works; `bun start` serves the app on one port            |

---

## 13. Risks and Decision Points for the Agent

| Risk                                            | What to do                                                                                                                                                                                                                                   |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Socket.IO does not run cleanly under Bun        | Follow the Bun engine setup in the Socket.IO blog post (section 2). If it still fails, use Node.js for the server runtime only, state that in the README, and report it. Do not change other stack choices without asking the product owner. |
| Server restart                                  | All rooms are lost by design (D6). Clients handle this with the "no longer available" message (8.6). Do not add persistence.                                                                                                                 |
| Ambiguity in a requirement                      | Use the default in `01-requirements.md` section 5.1 and list it in the final report. Do not invent new behaviour.                                                                                                                            |
| Clock skew between devices                      | Handled by the server offset method (6.5). Never use client clocks for game logic.                                                                                                                                                           |
| Activity detection false positives or negatives | Activity is defined only by the events in 8.7. Do not widen the definition without asking.                                                                                                                                                   |

---

## 14. Definition of Done

- All Must requirements in `01-requirements.md` are implemented and traced to tests.
- All acceptance criteria AC-01 to AC-20 pass, with AC-02, AC-07, AC-09, AC-11, AC-12, and AC-17 automated in Playwright. Inactivity criteria AC-15 and AC-16 are covered by server tests with a shortened `ROOM_INACTIVITY_MS`.
- `bun run typecheck`, `bun run test`, `bun run test:e2e`, and `bun run build` all pass.
- All room state access goes through `roomStore.ts`.
- No session token or display name is logged.
- No database, Redis, or Docker dependency is required to run the app.
- README explains how to run locally, how to test, and how to deploy one process.
- Open questions OQ-1 to OQ-8 are noted as configurable where the default could change.

---

## 15. Decisions Used

From the stakeholder questionnaire:

- Random X/O assignment (D1).
- Auto-restart after 10 s (D2).
- Per-player time and combined total (D3).
- Game waits indefinitely on disconnect (D4).
- Display names (D5), refresh-safe session but no persistence across server restarts (D6), draws counted (D7), two players only (D8).
- Stack: Bun + TypeScript + Socket.IO backend; React + Tailwind frontend (D9).
- No Redis or database; in-memory state (D10).
- Room closes after 30 minutes without user activity; with both players disconnected, counted from the last disconnect. User activity means real input on the page; minimising or switching tabs does not count (D11).

Everything else is a stated default in `01-requirements.md` section 5.1 and remains provisional until the product owner confirms.
