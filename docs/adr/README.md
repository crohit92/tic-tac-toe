# Architecture Decision Records

These records are the single source of truth for the architecture of Tic-Tac-Toe. They are derived from the requirements baseline of 2026-12-09 (`../01-requirements.md`). Developer and review agents work from them. If an implementation PR goes back and forth between developer and reviewer, the ADR is probably ambiguous: fix the ADR, not the code (requirements section 7.1).

## Format and process

Each record has: **Status**, **Date**, **Module**, **Sources** (requirement IDs), then **Context**, **Decision**, **Alternatives considered** and **Consequences**.

1. Copy the format of an existing record and use the next free four-digit number.
2. A new record is written with status `Accepted`. The pull request is the proposal: the record takes effect only when a person approves the pull request and it is merged. A record kept on `main` for later discussion is marked `Proposed`.
3. A replaced record is kept and marked `Superseded by ADR-XXXX`. The new record says which one it replaces.
4. A change to a module boundary, a protocol field, or a rule in these records needs an ADR change in the same pull request as the code.

Quality gates, CI, lint and format, the test strategy, and the tools that enforce the architecture rules AR-1 to AR-5 are decided by the PBI P02 records, numbered from 0017.

## Index

| ADR | Title | Module | Status |
|---|---|---|---|
| [0001](0001-stack-and-runtime.md) | Stack and runtime | cross-cutting | Accepted |
| [0002](0002-repository-layout-and-bun-workspaces.md) | Repository layout and Bun workspaces | cross-cutting | Accepted |
| [0003](0003-server-authoritative-state.md) | Server-authoritative state for online games | cross-cutting | Accepted |
| [0004](0004-injected-clock-and-randomness.md) | Injected clock and randomness | cross-cutting | Accepted |
| [0005](0005-in-memory-storage-single-process.md) | In-memory room storage in a single process | cross-cutting | Accepted |
| [0006](0006-realtime-protocol.md) | Realtime protocol: commands, views and error codes | cross-cutting | Accepted |
| [0007](0007-session-tokens-and-reconnect.md) | Session tokens and reconnect | cross-cutting | Accepted |
| [0008](0008-shared-pure-game-rules.md) | Shared library: pure game rules | `packages/shared` | Accepted |
| [0009](0009-shared-computer-opponent.md) | Shared library: computer opponent | `packages/shared` | Accepted |
| [0010](0010-shared-clock-model.md) | Shared library: chess-clock model and arithmetic | `packages/shared` | Accepted |
| [0011](0011-server-rooms-and-lifecycle.md) | Server: rooms, seats and room lifecycle | `apps/server` | Accepted |
| [0012](0012-server-gateway-and-hosting.md) | Server: Socket.IO gateway, configuration and static hosting | `apps/server` | Accepted |
| [0013](0013-server-ticker-countdown-and-expiry.md) | Server: one ticker for the rematch countdown and room expiry | `apps/server` | Accepted |
| [0014](0014-web-client-structure-and-socket-boundary.md) | Web client: structure, one socket boundary and presentational UI | `apps/web` | Accepted |
| [0015](0015-web-vs-computer-controller.md) | Web client: vs-Computer controller | `apps/web` | Accepted |
| [0016](0016-e2e-harness-and-controllable-time.md) | End-to-end: Playwright harness with controllable time | `e2e` | Accepted |

### By module

| Module | Own ADRs | Cross-cutting ADRs that bind it |
|---|---|---|
| `packages/shared` (pure rules, AI, protocol, clocks) | 0008, 0009, 0010 | 0002, 0004, 0006 |
| `apps/server` (rooms, gateway, clocks, expiry) | 0011, 0012, 0013 | 0001, 0003, 0004, 0005, 0006, 0007 |
| `apps/web` (UI, socket boundary, vs-Computer controller) | 0014, 0015 | 0001, 0003, 0004, 0006, 0007, 0010 |
| `e2e` (harness, mocked time) | 0016 | 0002, 0004 |

## Traceability: requirements to ADRs

Every functional (section 5) and non-functional (section 6) requirement in `../01-requirements.md` maps to at least one ADR.

| Requirement | Summary | ADRs |
|---|---|---|
| FR-01 | Home: create, join, vs Computer | 0014 |
| FR-02 | Display name with inline validation | 0006, 0014 |
| FR-03 | Create room, Seat A, code in large text | 0011, 0014 |
| FR-04 | Copy code button | 0014 |
| FR-05 | Join with name and case-insensitive code | 0006, 0014 |
| FR-06 | Unknown code / full room messages | 0006, 0011 |
| FR-07 | Land in the room with no extra step | 0006, 0014 |
| FR-10 | Creator sees "Waiting for opponent" and code | 0011, 0014 |
| FR-11 | Live update on join, random marks | 0006, 0011 |
| FR-12 | Turn indicator | 0006, 0014 |
| FR-13 | Only the player on turn, only empty cells | 0003, 0008, 0011, 0014 |
| FR-14 | Win and draw detection, winning line | 0008, 0011, 0014 |
| FR-15 | Result, countdown, auto next game, alternation | 0008, 0011, 0013 |
| FR-16 | Server is authoritative | 0003 |
| FR-20 | Pick difficulty and mark | 0015 |
| FR-21 | Easy / Medium / Hard, Hard never loses | 0009 |
| FR-22 | Change difficulty resets scores and clocks | 0015 |
| FR-23 | vs Computer auto next game | 0015 |
| FR-24 | vs Computer works offline | 0014, 0015, 0016 |
| FR-25 | vs Computer refresh restore | 0015 |
| FR-30 | Scorecard: wins and draws | 0006, 0011, 0014, 0015 |
| FR-31 | Scores belong to seats, abandoned games not counted | 0010, 0011 |
| FR-40 | Chess clocks, `mm:ss` / `h:mm:ss` | 0010 |
| FR-41 | Total clock | 0010, 0014 |
| FR-42 | Server owns clocks, client ticks and corrects | 0003, 0010 |
| FR-43 | Clocks stop when paused, in countdown, while waiting | 0010, 0011 |
| FR-50 | `sessionStorage` token, automatic reconnect | 0007, 0014 |
| FR-51 | Pause while a seat is disconnected | 0007, 0011, 0014 |
| FR-52 | Resume from the same state | 0007, 0011 |
| FR-53 | Leave room with confirmation | 0011, 0014 |
| FR-54 | Delete after 30 minutes with nobody connected; "This room has closed" | 0007, 0011, 0013 |
| FR-55 | Invalid token treated as a fresh join | 0006, 0007 |
| FR-60 | 360 px without horizontal scrolling | 0014 |
| FR-61 | Accessible cell buttons, keyboard play | 0014 |
| FR-62 | ARIA live status | 0014 |
| NFR-01 | Move visible to the opponent within 300 ms | 0003, 0006, 0012 |
| NFR-02 | 500 concurrent rooms in one process | 0005, 0013 |
| NFR-03 | Schema validation, 128-bit tokens, rate limits, no secrets | 0006, 0007, 0012 (secret scanning: P02) |
| NFR-04 | Injected time and randomness | 0004, 0009, 0013, 0016 |
| NFR-05 | One process, configured by environment variables | 0001, 0012 |
| NFR-06 | Strict TypeScript, boundaries enforced by tooling | 0001, 0002 (enforcement tools: P02) |

Unmapped FR/NFR IDs: **none**.

### Decisions and assumptions

| ID | ADRs |
|---|---|
| D1 Game modes | 0014, 0015 |
| D2 Responsive web | 0001, 0014 |
| D3 Stack | 0001 |
| D4 Display name only | 0007 |
| D5 Computer levels | 0009 |
| D6 Computer in the browser, shared rules | 0002, 0008, 0015 |
| D7 Server memory only | 0005 |
| D8 Random marks, auto rematch | 0011 |
| D9 Scorecard, clocks, reconnect | 0007, 0010, 0011 |
| D10 Pause; delete after 30 minutes with nobody connected | 0011, 0013 |
| A1 5-second countdown | 0008, 0011, 0013, 0015 |
| A2 First move alternates | 0008, 0011, 0015 |
| A3 Chess clocks | 0010 |
| A4 Room code alphabet | 0006, 0011 |
| A5 Display name rules | 0006 |
| A6, A7 Full room / unknown code | 0006, 0011 |
| A8 Leaving | 0011 |
| A9 Human picks mark vs Computer | 0015 |
| A10 vs Computer in `sessionStorage` | 0015 |
| A11 Computer delay, 0 in tests | 0015, 0016 |
| A12 Browsers | 0016 (CI matrix: P02) |
| A13 Reconnect window | 0007 |

## Open points for the product owner

These follow the requirements as written. Each one needs a requirement change and a new ADR if the answer differs.

1. **A player who closes their tab cannot get their seat back** (the token was in `sessionStorage`). The other player stays paused until they leave. See ADR 0007.
2. **Clocks stay with the seat** when a new player takes a freed seat, like scores. See ADR 0010.
3. **Changing difficulty mid-game** abandons the game and starts a new session. See ADR 0015.
