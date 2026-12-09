# ADR 0015: Web client: vs-Computer controller

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `apps/web` (`src/vsComputer/`)
- **Sources:** `01-requirements.md` D5, D6, A1, A2, A3, A9, A10, A11, FR-20 to FR-25, FR-30, FR-40, FR-41, FR-43, NFR-04; AC-08, AC-09, AC-10

## Context

vs Computer runs entirely in the browser (D6) and must work with the network blocked (FR-24, AC-09). It needs the same rules as the server (ADR 0008), the AI (ADR 0009), chess clocks (ADR 0010), a rematch countdown (A1), a visible 300–600 ms computer delay that tests can set to 0 (A11), and restore after a refresh from `sessionStorage` (A10, FR-25). Here the browser is the authority, so this controller plays the role that the room service plays online.

## Decision

### State

```ts
interface VsComputerState {
  version: 1;
  difficulty: Difficulty;
  humanMark: Mark;                         // chosen before the first game (A9)
  phase: "playing" | "countdown";
  game: Game;
  firstMover: Mark;                        // of the current or last game
  wins: { human: number; computer: number };
  draws: number;
  result: Outcome | null;                  // set only in "countdown"
  nextGameAt: number | null;               // browser clock time; set only in "countdown"
  clocks: ClockState<"human" | "computer">;
}
```

Before the first game there is no state. The screen shows a setup form with difficulty and mark (FR-20).

### Controller

`createVsComputerController({ clock, random, scheduler, storage, aiDelay })` in `src/vsComputer/controller.ts`. It owns the state and is its only writer. Screens subscribe through `useSyncExternalStore`.

| Method / event | Rule |
|---|---|
| `start(difficulty, humanMark)` | New session: `newGame("X")`, `firstMover: "X"` (A9), zero scores and clocks, X's side's clock runs. |
| `move(index)` | Only in `playing` and only on the human's turn; otherwise ignored. `applyMove` with the human mark (ADR 0008). Then the same outcome handling as below. |
| Computer's turn | Whenever the side to move is the computer, the controller schedules `scheduler.after(delay, ...)`, where `delay = aiDelay.min + random.int(aiDelay.max - aiDelay.min + 1)`. When the job runs it calls `chooseMove(game, difficulty, random)` (ADR 0009) and applies it. The computer's clock runs during the delay, because it is the computer's turn (A3). |
| Outcome | Win: `wins.human` or `wins.computer` + 1. Draw: `draws + 1`. Clocks stop, `phase: "countdown"`, `nextGameAt = now + DEFAULT_REMATCH_COUNTDOWN_MS` (5000, A1), and `scheduler.after` the remaining time to start the next game. (FR-23) |
| Next game | `firstMover = nextFirstMover(firstMover)` (A2), `newGame(firstMover)`, first mover's clock runs, `phase: "playing"`. |
| `changeDifficulty(d)` | Starts a new session with the new difficulty and the same human mark. Scores and clocks reset, and any game in progress is abandoned (FR-22). The control is available at any time. Changing it between games is the case FR-22 names. |
| `quit()` | Cancels scheduled jobs, removes the stored state, returns home. |

Each change writes the full state to `sessionStorage` under `ttt.vsComputer` (A10). Every scheduled job is cancelled when it is replaced or on `quit`, so at most one computer move and one countdown are pending.

### Restore after refresh (FR-25, AC-10)

- On start-up, `main.tsx` reads `ttt.vsComputer` (only if `ttt.online` is absent). It is parsed with a zod schema. A missing, corrupt or older-`version` value is removed, and the app goes home.
- A valid state is restored exactly, including `clocks.since`. The time between unload and reload therefore counts for the side that was to move. This keeps the clock rule simple: wall time on your turn is your time.
- After restore, pending work is rescheduled from the state: if the computer is to move, a new delay starts; in `countdown`, the next game starts after `max(0, nextGameAt - now)`.

### Test settings (A11)

- `aiDelay` defaults to `{ min: 300, max: 600 }`.
- `main.tsx` sets `aiDelay` to `{ min: 0, max: 0 }` when the page URL has the query parameter `aiDelay=0`. This is harmless in production: it only makes the computer answer faster.
- Unit tests pass a `FakeClock`, `FakeRandom`, `FakeScheduler` and an in-memory storage object (ADR 0004).

### Offline (FR-24)

- `src/vsComputer/` imports only `@ttt/shared`. It never imports `net/` or `online/` (ADR 0014), and the socket is created only for online play.
- The production build does not code-split the vs-Computer screen. Once the page has loaded, everything it needs is already in memory. The end-to-end test blocks the network after load and completes a game (AC-09).

## Alternatives considered

- **Run vs Computer through the server as a room with a bot seat:** reuses online code, but breaks D6 and FR-24.
- **Keep state in React component state only:** hard to restore after refresh, and the scheduling would live inside `useEffect` calls that are hard to test.
- **A Web Worker for the AI:** the search is cached and takes milliseconds (ADR 0009), so a worker would only add complexity.
- **Pause the clock while the page is unloaded:** needs an unload handler, which is unreliable on mobile browsers. Counting wall time is predictable.
- **A build-time switch for the AI delay:** the end-to-end tests run against the production build, so a URL parameter is the simplest switch that works there.

## Consequences

- The vs-Computer mode is a plain, fully testable state machine that uses the same shared modules as the server.
- The table components render it through the same `TableModel` as online play (ADR 0014).
- **Negative:** changing difficulty mid-game abandons that game, which a player might not expect. The control's label says "New game at difficulty…" to make that clear.
- **Negative:** reloading during the computer's turn restarts its delay. That is invisible to the player.
