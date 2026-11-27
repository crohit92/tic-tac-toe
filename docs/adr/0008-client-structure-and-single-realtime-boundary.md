# ADR 0008: Client structure with one realtime boundary

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `02-build-spec-for-ai-agent.md` sections 3, 8; `03-module-architecture.md` sections 2.3, 3, 4.9 to 4.11, 5

## Context

The room screen shows several things that change together: the board, the turn banner, two player panels with timers, the scorecard, the countdown and the closing notice. They all update from the same server messages. Without a clear boundary, components would each open a connection, read storage and compute game state, and the screens would drift apart. The accessibility and responsive requirements (NFR-03 to NFR-05) are easier to meet and test on small pure components.

## Decision

- The client (`client/src/`) has these parts:
  - `lib/socket.ts` is the **only** module that talks to Socket.IO. It exposes typed functions for commands and subscriptions (`03-module-architecture.md` section 4.9).
  - `state/roomStore.ts` holds the latest `RoomView`. Only `lib/socket.ts` writes to it.
  - `lib/session.ts` and `lib/activity.ts` handle browser storage and activity reporting.
  - `pages/` (Home, Room) connect data to components.
  - `components/` are **presentational**. They receive props and render. They do not import `lib/socket.ts` or `state/roomStore.ts` (ENG-47).
- Client components never decide game outcomes or timer totals. They show values from the view, adjusted for the server clock offset (`03-module-architecture.md` section 5).
- The client may import from `shared/` only (ENG-42).
- Components are tested with fixed props using React Testing Library (ENG-11).

## Consequences

- Connection behaviour is found in one place, and state is written in one place.
- Components can be tested in isolation and reused.
- Accessibility work is done once in the components.
- **Negative:** pages need a little wiring to pass store values to components.
- **Negative:** developers may be tempted to call the socket from a component. The lint and dependency checks (ADR 0009) prevent it.

## Alternatives considered

- **A global store that every component subscribes to directly:** easy to misuse, and components end up holding their own copies.
- **Each component calls Socket.IO:** duplicates connections and listeners.
- **Server-rendered pages:** not needed for one real-time screen, and it adds a layer the stack does not require.
