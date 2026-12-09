# Tic-Tac-Toe: Requirements

| Field | Value |
|---|---|
| Product | Tic-Tac-Toe (responsive web: online two-player and vs Computer) |
| Version | 1.0 baseline |
| Date | 2026-12-09 |
| Status | Baseline from the requirements questionnaire of 2026-12-09. Items marked **ASSUMPTION** need product-owner confirmation; the stated default applies until then. |
| Backlog | Azure DevOps board `crohit/TicTacToe` (see `docs/pbi/backlog.md`) |

---

## 1. Purpose

People want a quick game of tic-tac-toe in the browser with nothing to install and no sign-up. They play either:

- **Online:** one person creates a room and shares its code outside the app (chat, call, SMS). A second person joins with the code. Both see the same live board.
- **vs Computer:** one person plays against a computer opponent at a chosen difficulty, entirely in the browser.

### 1.1 Business goals

| ID | Goal | Measure |
|---|---|---|
| G1 | Start playing fast | A new user can make a first move in under 60 seconds, with no sign-up. |
| G2 | One truth for online games | Both online players always see the same board, turn, score and clocks. |
| G3 | No manual needed | Each screen explains itself; there is no separate help page. |

---

## 2. Scope

### 2.1 In scope (v1.0)

- Online mode: create room, join by code, exactly two players, real-time shared board.
- vs Computer mode: Easy, Medium and Hard difficulty, running in the browser.
- Display names (no accounts).
- Standard 3x3 rules: turns, win, draw, no overwriting.
- Random X/O assignment and automatic next game (auto-rematch) in online mode.
- Scorecard (wins per player and draws) across the games of one room or session.
- Clocks: time per player and a combined total.
- Reconnect after a page refresh or a short network drop.
- Pause while an online player is disconnected; room expiry after inactivity.
- Responsive layout for desktop and mobile browsers.

### 2.2 Out of scope (v1.0)

- Accounts, login, persisted profiles, game history beyond the life of a room.
- Spectators or more than two players.
- Chat, voice, video.
- Leaderboards.
- Native mobile or desktop apps.
- Databases, Redis or any external store.
- Dark mode and internationalisation (English only).
- Sharing the room code from inside the app beyond a "Copy code" button.

---

## 3. Glossary

| Term | Meaning |
|---|---|
| Room | An online session for two players, identified by a room code. Holds the board, scorecard and clocks. |
| Room code | 6-character code that identifies a room. |
| Seat | One of the two player positions in a room (Seat A = creator, Seat B = joiner). Scores belong to seats. |
| Mark | `X` or `O`. |
| Game | One round, from an empty board to a win or draw. |
| Session | All consecutive games in one room (online) or one vs-Computer sitting. The scorecard covers the session. |
| Session token | A secret the server issues to a seat so the same browser can reclaim that seat after a refresh. |
| Paused | An online game state in which moves are blocked because a seated player is disconnected. |

---

## 4. Agreed Decisions

From the requirements questionnaire, 2026-12-09.

| # | Topic | Decision |
|---|---|---|
| D1 | Game modes | **Online 2-player** and **vs Computer**. No local hot-seat mode. |
| D2 | Platform | **Responsive web** app. |
| D3 | Stack | **Bun + TypeScript** server with **Socket.IO**; **React** + Tailwind CSS client. |
| D4 | Identity | **Display name only.** No accounts. |
| D5 | Computer opponent | **Easy / Medium / Hard.** Easy = random legal move. Medium = best move about half the time, random otherwise. Hard = unbeatable (minimax). |
| D6 | Computer location | vs Computer runs **entirely in the browser**. It needs no server connection. It uses the same rules library as the server. |
| D7 | Storage | **Server memory only.** Rooms survive a page refresh but not a server restart. No database or Redis. |
| D8 | Mark assignment and rematch | Marks are assigned **randomly** when the second player joins. X moves first in game 1. The next game **starts automatically** after a short countdown, and the first move alternates. |
| D9 | Extras | **Scorecard**, **clocks** (per player and total) and **reconnect on refresh**. |
| D10 | Disconnects | The game **pauses** while a player is away, and the seat is held. A room is **deleted after 30 minutes with nobody connected**. |
| D11 | Backlog | PBIs are agent-generated, live on the **Azure DevOps board** `crohit/TicTacToe`, and are reviewed by a human. |

### 4.1 Assumptions to confirm

| # | Topic | Default used |
|---|---|---|
| A1 | Rematch countdown | 5 seconds, shown on both screens. |
| A2 | First move in later games | The player who moved second in the previous game moves first in the next. This alternates after draws too. |
| A3 | What a player's clock measures | **Chess-clock style:** a player's clock runs only during their own turn, while the game is not paused. **Total** is the sum of both clocks. Clocks accumulate across the session and do not reset per game. |
| A4 | Room code format | 6 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, which leaves out look-alikes `0 O 1 I`. Input is case-insensitive. |
| A5 | Display name | Required. 1–20 characters after trimming. The two players may use the same name. |
| A6 | Joining a full room | Refused with "This room is full." |
| A7 | Unknown code | Refused with "No room found with this code." |
| A8 | Leaving | A **Leave room** button frees the seat. If the other player is still present, the current game is abandoned without a score change and the room waits for a new joiner. The scores stay with the seat. If both seats are empty, the room is deleted at once. |
| A9 | Who starts vs Computer | The human picks X or O before the first game; X moves first. After that the first move alternates, as in A2. |
| A10 | vs Computer refresh | The vs-Computer session (board, difficulty, scorecard, clocks) is kept in `sessionStorage` and restored after a refresh. |
| A11 | Computer move delay | The computer waits 300–600 ms before moving so its move is visible. Tests can set this to 0. |
| A12 | Browsers | Latest two versions of Chrome, Edge, Firefox and Safari. Phone widths from 360 px. |
| A13 | Reconnect window | No limit while the room exists. The room lives until the 30-minute empty-room expiry in D10. |

---

## 5. Functional Requirements

Priority: **M** = must, **S** = should.

### 5.1 Home

| ID | Requirement | Pri |
|---|---|---|
| FR-01 | The home screen offers **Play online: Create room**, **Play online: Join room** and **Play vs Computer**. | M |
| FR-02 | Online choices ask for a display name (A5). Invalid input is explained beside the field. | M |
| FR-03 | **Create room** creates a room, places the creator in Seat A and shows the room code in large text. | M |
| FR-04 | A **Copy code** button copies the room code to the clipboard and confirms with "Copied". | M |
| FR-05 | **Join room** takes a display name and a room code (case-insensitive, A4). | M |
| FR-06 | An unknown code shows A7. A full room shows A6. | M |
| FR-07 | After creating or joining, the user lands in the room with no extra confirmation step. | M |

### 5.2 Online lobby and game

| ID | Requirement | Pri |
|---|---|---|
| FR-10 | While alone, the creator sees "Waiting for opponent" and the room code. | M |
| FR-11 | When the second player joins, both screens update without a reload. Marks are assigned randomly (D8). Each player sees their own name and mark and the opponent's. | M |
| FR-12 | A turn indicator clearly shows whose turn it is ("Your turn" / "Waiting for {name}"). | M |
| FR-13 | Only the player whose turn it is can place a mark, and only on an empty cell. The server rejects other moves, and the client disables them. | M |
| FR-14 | The server detects a win (3 in a row, column or diagonal) and a draw (full board, no winner). The winning line is highlighted. | M |
| FR-15 | After a win or draw, both screens show the result and an A1 countdown. Then a new game starts automatically with the first move alternating (A2). | M |
| FR-16 | The server is authoritative. The client shows server state and never decides results on its own. | M |

### 5.3 vs Computer

| ID | Requirement | Pri |
|---|---|---|
| FR-20 | The player picks a difficulty (Easy / Medium / Hard) and a mark (A9) before the first game. | M |
| FR-21 | The computer behaves as D5. On **Hard** the computer never loses. | M |
| FR-22 | The player can change difficulty between games; this resets the scorecard and clocks. | S |
| FR-23 | After a game ends, the next game starts automatically after the A1 countdown. | M |
| FR-24 | vs Computer works with no server connection, for example offline after the page has loaded. | M |
| FR-25 | A refresh restores the vs-Computer session (A10). | S |

### 5.4 Scorecard

| ID | Requirement | Pri |
|---|---|---|
| FR-30 | A scorecard shows each player's wins and the number of draws for the session. | M |
| FR-31 | Online, scores belong to seats and persist for the life of the room. They reset only when a new room is created. An abandoned game (A8) does not change scores. | M |

### 5.5 Clocks

| ID | Requirement | Pri |
|---|---|---|
| FR-40 | Each player has a clock with A3 semantics, displayed as `mm:ss` (or `h:mm:ss` after an hour). | M |
| FR-41 | A **Total** clock shows the sum of both player clocks. | M |
| FR-42 | Online, the server owns clock values. Clients display server values and may tick locally between updates, but they correct to the server value on each update. | M |
| FR-43 | Clocks do not run while a game is paused, during the rematch countdown, or while waiting for an opponent. | M |

### 5.6 Reconnect, pause, leave, expiry (online)

| ID | Requirement | Pri |
|---|---|---|
| FR-50 | On joining, the browser stores the room code and session token in `sessionStorage`. After a refresh or network drop it reconnects to the same seat with no user action. | M |
| FR-51 | While a seated player is disconnected, the game is paused. The other player sees "{name} disconnected. Waiting for them to return." Moves are blocked. | M |
| FR-52 | When the player returns, the game resumes from the same state. | M |
| FR-53 | **Leave room** behaves as A8, after a confirmation prompt. | M |
| FR-54 | A room with no connected players for 30 minutes is deleted. A browser that tries to reconnect to a deleted room sees "This room has closed" and a link home. | M |
| FR-55 | An invalid or stale session token cannot take a seat. It is treated as a fresh join attempt (A6/A7). | M |

### 5.7 Layout and accessibility

| ID | Requirement | Pri |
|---|---|---|
| FR-60 | The layout works at 360 px and up without horizontal scrolling. | M |
| FR-61 | Board cells are buttons with accessible labels ("Row 1, column 2, empty"). The game can be played with the keyboard alone. | M |
| FR-62 | Status changes (turn, result, pause) are announced through an ARIA live region. | S |

---

## 6. Non-Functional Requirements

| ID | Requirement |
|---|---|
| NFR-01 | **Latency:** a move appears on the opponent's screen within 300 ms on a normal connection. |
| NFR-02 | **Capacity:** one server process handles at least 500 concurrent rooms. |
| NFR-03 | **Security:** all client input is validated on the server against schemas. Session tokens are unguessable (≥ 128 bits of randomness). Moves and room actions are rate-limited per connection. No secrets in the repository. |
| NFR-04 | **Determinism:** time and randomness are injected, so the rules, the AI, the timers and the expiry are testable without real waiting. |
| NFR-05 | **Deployability:** one process serves both the built client and the Socket.IO endpoint, configured only by environment variables (`PORT` and similar). |
| NFR-06 | **Maintainability:** strict TypeScript. Module boundaries are enforced by tooling (section 7). |

---

## 7. Engineering Guidelines (mandatory)

These come from the project guidelines and apply to every PBI.

### 7.1 Architecture documentation

- Architecture is documented **per module** as **Architecture Decision Records** in `docs/adr/`. Each ADR records context, decision, alternatives considered and consequences.
- ADRs are reviewed periodically. If a PR goes back and forth repeatedly between the developer agent and the review agent, the ADR is probably ambiguous. **Fix the ADR, not the code.**
- Before implementation starts, subagents challenge the architecture to find weak points (architecture review).

### 7.2 Quality gates (enforced in CI)

| ID | Gate |
|---|---|
| QG-1 | Linting passes with zero errors. |
| QG-2 | Formatting check passes. |
| QG-3 | Type check (strict) passes. |
| QG-4 | Unit tests pass, with **line and branch coverage ≥ 80%** per package. |
| QG-5 | End-to-end tests pass. External systems are mocked, and time is controllable, so the gate runs fast. |
| QG-6 | All architecture rule scripts in 7.3 pass. |
| QG-7 | The production build succeeds. |

### 7.3 Architecture rules (enforced by scripts in CI)

| ID | Rule |
|---|---|
| AR-1 | Every import inside the library package (`packages/shared`) is relative. It has no path aliases and no self-package imports. |
| AR-2 | The library does not depend on any application (`apps/*`). |
| AR-3 | There are no circular dependencies between modules or files. |
| AR-4 | No secrets in code or history (secret scanning). |
| AR-5 | Every script in every `package.json` is documented in `README.md` or `CONTRIBUTING.md`. |

### 7.4 Backlog

- PBIs are **generated by an agent**, never hand-written, and **reviewed by a human**.
- Each PBI links to its **predecessors and successors** (ADO Predecessor/Successor links).
- Each PBI states its **acceptance criteria** and an **exit condition** that defines success.

---

## 8. Proposed Module Structure

To be confirmed and detailed by the ADRs.

| Module | Path | Role | May depend on |
|---|---|---|---|
| Shared library | `packages/shared` | Pure game rules, computer opponent, protocol contract (event names, zod schemas, error codes), clock arithmetic | nothing internal |
| Server | `apps/server` | Socket.IO gateway, room store, room lifecycle, clocks, expiry, static hosting | `packages/shared` |
| Web client | `apps/web` | React UI, socket client, vs-Computer controller, session storage | `packages/shared` |
| E2E | `e2e/` | Playwright tests against a built server with a controllable clock | apps (as black boxes) |

---

## 9. Acceptance Scenarios (end to end)

| ID | Scenario |
|---|---|
| AC-01 | Alice creates a room and sees a 6-character code. Bob joins with the code in lowercase. Both see each other's name and mark within 1 s. |
| AC-02 | Bob joins a room that already has two players and sees "This room is full." A bad code shows "No room found with this code." |
| AC-03 | The player not on turn cannot place a mark. A taken cell cannot be overwritten. |
| AC-04 | A completed row ends the game. Both see the winner, the line is highlighted, the score increments and a new game starts after the countdown with the other player moving first. |
| AC-05 | A full board with no line is a draw. Draws increments and the next game starts. |
| AC-06 | Bob refreshes mid-game. Alice sees the paused message. Bob is back in his seat with the same board, scores and clocks, and play resumes. |
| AC-07 | Both players close their tabs. After 30 minutes (simulated clock) the room is deleted, and a reconnect attempt shows "This room has closed". |
| AC-08 | A player's clock advances only during their own turn. Total equals the sum of both clocks. |
| AC-09 | vs Computer on Hard: across every possible human move sequence, the computer never loses (unit-tested exhaustively). In the browser, a game completes with the network blocked. |
| AC-10 | vs Computer: a refresh restores board, difficulty, scorecard and clocks. |
| AC-11 | Leave room asks for confirmation, frees the seat and leaves the scores with the seat. The remaining player sees "Waiting for opponent". |
| AC-12 | The full UI is usable at 360 px wide and with the keyboard only. |
