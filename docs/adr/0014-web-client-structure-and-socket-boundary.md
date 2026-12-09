# ADR 0014: Web client: structure, one socket boundary and presentational UI

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `apps/web` (UI, socket client, online play)
- **Sources:** `01-requirements.md` D1, D2, G1, G3, FR-01 to FR-07, FR-10 to FR-16, FR-24, FR-30, FR-40 to FR-42, FR-50 to FR-55, FR-60 to FR-62, NFR-01; AC-01 to AC-08, AC-11, AC-12

## Context

The web client has two modes with the same table: a board, a turn indicator, two player panels with clocks, a scorecard, a countdown. Online, the state comes from the server (ADR 0003). In vs Computer, it comes from a local controller (ADR 0015), which must work with no connection (FR-24). If components talk to the socket or to storage directly, the two modes duplicate the table, and the offline mode can pull in the socket by accident. Accessibility (FR-61, FR-62) and the 360 px layout (FR-60) are easiest to get right once, in shared components.

## Decision

### Code layout (`apps/web/src/`)

| Folder / file | Role | May import |
|---|---|---|
| `main.tsx` | **Composition root.** Creates the real ports (ADR 0004) and the stores, then renders `App`. | everything |
| `app/` | `App.tsx` chooses the screen from application state: `home`, `online`, `vsComputer`, `closed`. | `screens/`, `online/`, `vsComputer/` |
| `screens/` | `HomeScreen`, `OnlineRoomScreen`, `VsComputerScreen`, `ClosedScreen`. They read a store, map it to a `TableModel`, render `ui/` components, and call controller methods. | `ui/`, `online/`, `vsComputer/`, `messages.ts`, `@ttt/shared` |
| `net/socketClient.ts` | The **only** module that imports `socket.io-client`. | `@ttt/shared` |
| `online/` | `onlineController.ts` (commands, resume flow, ADR 0007), `onlineStore.ts` (latest `RoomView`, clock offset, connection status), `onlineSession.ts` (`sessionStorage` key `ttt.online`). | `net/`, `@ttt/shared` |
| `vsComputer/` | The vs-Computer controller (ADR 0015). | `@ttt/shared` only; **never** `net/` or `online/` |
| `ui/` | **Presentational** components and the `TableModel` type. Props in, markup out. | `ui/`, `@ttt/shared` types and `formatDuration` |
| `messages.ts` | Every user-facing string, including the texts for error codes (ADR 0006). | nothing |

The boundary checks that enforce the "May import" column are set up in PBI P02.

### Rules

1. **One socket.** `socketClient` creates the Socket.IO connection **lazily**, on the first online action or on start-up when `ttt.online` exists. Opening the app for vs Computer never opens a connection (FR-24).
2. **`socketClient` API:** `create`, `join`, `resume`, `move`, `leave` each return a promise of the typed acknowledgement. An acknowledgement that does not arrive within 5 seconds resolves as `{ ok: false, error: "INTERNAL" }`. It also offers `onState`, `onClosed` and `onStatus` (`connected`, `reconnecting`, `refused`) subscriptions. It validates nothing itself; payloads come from the controller, already checked with the shared schemas.
3. **One writer per store.** Only `onlineController` writes `onlineStore`. Stores are tiny objects with `get`, `subscribe` and controller-only `set`, read in React through `useSyncExternalStore` (ADR 0001).
4. **`ui/` components** receive everything through props: no store, no storage, no socket, no reading of time. A display tick comes from a `useNow()` hook in `screens/`, driven by the injected `Scheduler` once a second (ADR 0004).
5. **`TableModel`** is the one shape both modes render: two player panels (name, mark, clock milliseconds, wins, active, connected), draws, total milliseconds, board cells with `playable` flags, winning line, status line, countdown seconds. `OnlineRoomScreen` builds it from a `RoomView` and the clock offset (ADR 0010). `VsComputerScreen` builds it from the controller's state.
6. **No game logic online.** Online screens show the view. They disable cells that are not playable in the view (not your turn, taken, paused, not playing), but never decide outcomes (ADR 0003).

### Screens and texts

- **Home** (FR-01, FR-02, FR-05): three actions. Name and code fields are validated with the shared zod schemas as the user submits. The message appears beside the field (`aria-describedby`). Code input is upper-cased on submit (A4).
- **Online room** (FR-03, FR-04, FR-10 to FR-15, FR-51): while waiting, the code in large text with a **Copy code** button (`navigator.clipboard.writeText`, then "Copied" for 2 seconds; if the clipboard is unavailable, the code is selected for manual copying). The turn line is "Your turn" or "Waiting for {name}". When paused: "{name} disconnected. Waiting for them to return." While the socket is reconnecting: "Connection lost. Trying to reconnect…".
- **Leave room** (FR-53): an in-page `<dialog>` asks for confirmation. `window.confirm` is not used. After `room:leave` succeeds, the session key is removed and the app goes home.
- **Closed** (FR-54): "This room has closed" and a link home.

### Accessibility and layout

- Board cells are `<button>` elements labelled "Row r, column c, empty" or "Row r, column c, X" (FR-61). Cells that cannot be played are `disabled`. Tab order follows the board, and Enter and Space work through native button behaviour.
- One `aria-live="polite"` region holds the status line: turn, result, pause, countdown start (FR-62).
- Colour is never the only signal: the active player and the winning line also have text or a visible outline.
- Tailwind layout is mobile-first. The board is `min(90vw, 420px)` wide, cells are at least 44 px, and nothing is wider than the viewport from 360 px (FR-60).

## Alternatives considered

- **Components that use the socket directly:** duplicate listeners, and the vs-Computer screen could open a connection.
- **Separate component sets per mode:** twice the accessibility and layout work, and the modes would drift apart.
- **A global store library (Redux, Zustand):** one view and one controller state do not need it (ADR 0001).
- **React Router with `/room/:code` URLs:** sharing a link is out of scope, and a refresh is handled by `sessionStorage`. A screen switch from state is enough.
- **`window.confirm` for Leave:** blocks the page, cannot be styled, and is awkward in automated browser tests.

## Consequences

- Socket behaviour is in one file, and online state is written in one place.
- The table, its accessibility and its layout are built and tested once, for both modes.
- vs Computer cannot accidentally depend on the network, and a boundary rule makes that a build error.
- **Negative:** screens contain mapping code from each mode's state to `TableModel`. It is plain and unit-testable.
