# Tic-Tac-Toe Online: Business Requirements Document

| Field    | Value                                                                                                     |
| -------- | --------------------------------------------------------------------------------------------------------- |
| Product  | Tic-Tac-Toe Online (web, two-player, real-time)                                                           |
| Version  | 1.0 (requirements baseline)                                                                               |
| Date     | 2026-11-27                                                                                                |
| Status   | Baseline. Items marked **ASSUMPTION** were not answered by the stakeholder and must be confirmed.         |
| Audience | Product owner, developers, QA, and the AI agent that builds the app (see `02-build-spec-for-ai-agent.md`) |

---

## 1. Purpose and Business Goal

Two people in different places want to play a quick game of tic-tac-toe together over the internet, without installing anything and without sharing a screen. One person creates a game room, shares a short code with the other person through any channel they already use (phone call, WhatsApp, SMS, etc.), and the second person joins with that code. Both see the same live board, take turns, and keep a running score and a record of how long they have been playing.

**Business goals**

1. A new user can start a playable game in under 60 seconds with no sign-up.
2. Both players always see the same board and the same turn state in real time.
3. The app is simple enough that no instructions beyond a single screen are needed.

---

## 2. Scope

### 2.1 In scope (version 1.0)

- Creating a game room that produces a room code.
- Joining an existing room with a room code.
- Display names for both players.
- Real-time shared 3x3 board between exactly two players.
- Standard tic-tac-toe rules: win, draw, turn order, no overwriting.
- Turn indicator that clearly highlights whose turn it is.
- Scorecard of wins per player and draws, across consecutive games in the same room.
- Automatic restart of the next game after each game ends.
- Timer showing time spent by each player and the combined total.
- Graceful handling of page refresh and temporary disconnection.
- Responsive layout that works on desktop and mobile browsers.

### 2.2 Out of scope (version 1.0)

- User accounts, login, passwords, or password reset.
- Spectators or more than two players in a room.
- In-app chat, voice, or video.
- Computer (AI) opponent.
- Persistent history of past rooms or games beyond the life of the room.
- Leaderboards across rooms or users.
- Native mobile apps (web only).
- Internationalisation (English only).
- Sharing the room code inside the app (the users share it outside the app, as the stakeholder requested).

---

## 3. Stakeholders and Users

| Role                  | Description                       | Key needs                                                               |
| --------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| Player (Room Creator) | Starts a game and shares the code | Quick room creation, easy-to-read code                                  |
| Player (Joiner)       | Receives the code and joins       | Join in one step, no confusion about whether they are in the right room |
| Product owner         | Defines what is built             | Matches the agreed behaviour                                            |

There are no administrators in version 1.0.

---

## 4. Glossary

| Term            | Meaning                                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Room            | A single shared session between two players, identified by a room code. Contains the board, the scorecard, and the timers.             |
| Room code       | A short code (6 characters) that identifies a room. Created by the system; shared by players outside the app.                          |
| Creator         | The player who created the room.                                                                                                       |
| Joiner          | The player who entered the room code to join.                                                                                          |
| Mark            | The symbol a player places on the board: `X` or `O`.                                                                                   |
| Game            | One round of tic-tac-toe, from an empty board to a win or draw.                                                                        |
| Match / Session | All consecutive games played in one room, while the room exists. The scorecard covers the session.                                     |
| Seat            | One of the two player positions in a room (Player A or Player B).                                                                      |
| Grace hold      | The state where a game is paused because a player has disconnected.                                                                    |
| User activity   | Any user input on the page: mouse movement or click, touch, key press, or scroll. Used to decide whether a room is still in use (D11). |

---

## 5. Assumptions and Decisions Already Agreed

These were confirmed by the stakeholder through the requirements questionnaire.

| #   | Topic                          | Agreed decision                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Who plays X or O               | Assigned **randomly** when the second player joins. The player assigned X moves first in game 1.                                                                                                                                                                                                                                                                                                                                             |
| D2  | What happens after a game ends | The next game **starts automatically after a 10-second timeout**. No confirmation click.                                                                                                                                                                                                                                                                                                                                                     |
| D3  | Time tracking                  | **Per-player time** plus a **combined total** for both players.                                                                                                                                                                                                                                                                                                                                                                              |
| D4  | Disconnect mid-game            | The game **waits indefinitely**. The board is paused until the player returns.                                                                                                                                                                                                                                                                                                                                                               |
| D5  | Player identity                | Each player enters a **display name**. No login.                                                                                                                                                                                                                                                                                                                                                                                             |
| D6  | Persistence                    | Room data survives a **page refresh**. Rooms are held in server memory, so a server restart ends all rooms.                                                                                                                                                                                                                                                                                                                                  |
| D7  | Draws                          | **Counted** on the scorecard.                                                                                                                                                                                                                                                                                                                                                                                                                |
| D8  | Spectators                     | **Not allowed**. A room holds exactly two players.                                                                                                                                                                                                                                                                                                                                                                                           |
| D9  | Tech stack                     | Backend: **Bun + TypeScript + Socket.IO**. Frontend: **React + Tailwind CSS**. No database and no Redis (see D10).                                                                                                                                                                                                                                                                                                                           |
| D10 | Storage                        | **No Redis or other database.** All room state is kept in server memory.                                                                                                                                                                                                                                                                                                                                                                     |
| D11 | Room closure by inactivity     | A room is **closed (deleted) after 30 minutes without user activity**. "User activity" means the user is doing something on the page (see FR-50). If both players are disconnected, the 30 minutes start when the last player disconnects. If at least one player is connected, the room stays open as long as that player is active. A player who minimises the browser and does nothing is treated as inactive, and their room is removed. |

### 5.1 Assumptions still to be confirmed

These were not explicitly answered. The product owner should confirm or correct them before build starts. The default used in the build is stated in each row.

| #   | Topic                                      | Default used in this document                                                                                                                                                                                                          |
| --- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Starting player after an auto-restart      | The player who moved **second** in the previous game moves first in the next game, so the first move alternates. Draws also alternate.                                                                                                 |
| A2  | Timer: when a player's clock runs          | A player's clock runs from the moment they join the room until they leave the room or disconnect. Time spent disconnected does not count for that player.                                                                              |
| A3  | Timer: what "total" means                  | The sum of both players' clocks. Timers keep running while waiting for the second player to join.                                                                                                                                      |
| A4  | Room expiry                                | A room is deleted after **30 minutes without user activity**, as defined in D11 and FR-50.                                                                                                                                             |
| A5  | Leaving a room                             | A player can click **Leave room**. Their seat becomes free. If both seats are empty the room is deleted immediately. Anyone with the code can take a free seat while the room still exists.                                            |
| A6  | Game paused while a player is away         | Moves are blocked. The remaining player sees "Waiting for [name] to reconnect". The disconnected player's seat stays reserved for them. If the disconnected player leaves (A5) the game is abandoned and the scorecard is not changed. |
| A7  | Scores after a player leaves               | The scorecard keeps the wins and draws already recorded. A new joiner into a freed seat starts with the same scores for the seat, so that the scorecard reflects seats, not individual people.                                         |
| A8  | Game start before both players are present | A game cannot start until two players are in the room. The creator sees a "Waiting for opponent" screen with the room code.                                                                                                            |
| A9  | Room code format                           | 6 characters, uppercase letters and digits. Characters that look alike (`O`, `0`, `I`, `1`) are excluded. Example: `K7Q4MR`.                                                                                                           |
| A10 | Display name rules                         | Required. 1 to 20 characters. Leading and trailing spaces trimmed. Duplicate names between the two players are allowed; the seat, not the name, identifies the player.                                                                 |
| A11 | Mobile support                             | Responsive web layout that works on common phone widths (360 px and up).                                                                                                                                                               |
| A12 | Browser support                            | Latest two versions of Chrome, Edge, Firefox, Safari (desktop and iOS/Android).                                                                                                                                                        |
| A13 | Score reset                                | Scores persist for the life of the room. They reset only when a new room is created.                                                                                                                                                   |
| A14 | Joining a full room                        | Refused with a clear message: "This room is full."                                                                                                                                                                                     |
| A15 | Invalid room code                          | Refused with a clear message: "No room found with this code."                                                                                                                                                                          |

---

## 6. Functional Requirements

Priority: **M** = Must have for v1.0, **S** = Should have. All v1.0 items are Must unless stated.

### 6.1 Home screen and room entry

| ID    | Requirement                                                                                                       | Priority |
| ----- | ----------------------------------------------------------------------------------------------------------------- | -------- |
| FR-01 | The home screen offers two choices: **Create room** and **Join room**.                                            | M        |
| FR-02 | **Create room** asks for a display name, then creates a room and shows the room code in large, easy-to-copy text. | M        |
| FR-03 | The room code can be copied to the clipboard with one click ("Copy code" button).                                 | M        |
| FR-04 | **Join room** asks for a display name and a room code. The code input is case-insensitive.                        | M        |
| FR-05 | If the code does not match a room, show "No room found with this code." (A15)                                     | M        |
| FR-06 | If the room already has two players, show "This room is full." (A14)                                              | M        |
| FR-07 | After creating or joining, the user lands directly in the room. No extra confirmation step.                       | M        |

### 6.2 Room lobby

| ID    | Requirement                                                                                                                      | Priority |
| ----- | -------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-08 | When the creator is alone in the room, the screen shows "Waiting for opponent" and the room code.                                | M        |
| FR-09 | When the second player joins, both screens update automatically without refreshing.                                              | M        |
| FR-10 | Marks are assigned randomly at the moment the second player joins (D1). Each player sees their own mark and the opponent's mark. | M        |
| FR-11 | A three-second start countdown is shown before game 1 begins. (Introduced for clarity; see open question OQ-3.)                  | S        |

### 6.3 Game board and rules

| ID    | Requirement                                                                                     | Priority |
| ----- | ----------------------------------------------------------------------------------------------- | -------- |
| FR-12 | The board is a 3x3 grid, shared in real time by both players.                                   | M        |
| FR-13 | Only the player whose turn it is can place a mark. Any other click is ignored.                  | M        |
| FR-14 | A mark can only be placed on an empty cell.                                                     | M        |
| FR-15 | After each move, the turn passes to the other player.                                           | M        |
| FR-16 | The game is won when a player has three of their marks in a row, column, or diagonal.           | M        |
| FR-17 | The game is a draw when all nine cells are filled and no player has won.                        | M        |
| FR-18 | When a game ends, moves are disabled and the result is shown: "[Name] wins!" or "It's a draw!". | M        |
| FR-19 | The winning three cells are highlighted.                                                        | S        |
| FR-20 | Placing a mark is confirmed to both players within one second on a normal connection.           | M        |

### 6.4 Turn indicator

| ID    | Requirement                                                                                                                | Priority |
| ----- | -------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-21 | The screen clearly shows whose turn it is, using the player's display name and mark (for example "Radha (X) to play").     | M        |
| FR-22 | The active player's panel is visually highlighted (for example a coloured border and a "Your turn" label for that player). | M        |
| FR-23 | Each player sees "Your turn" or "[Opponent name]'s turn" in plain words, not only colour.                                  | M        |
| FR-24 | When the game is paused (FR-30), the turn indicator shows "Paused: waiting for [name] to reconnect".                       | M        |

### 6.5 Auto-restart and first move

| ID    | Requirement                                                                                                       | Priority |
| ----- | ----------------------------------------------------------------------------------------------------------------- | -------- |
| FR-25 | When a game ends, a 10-second countdown is shown ("Next game in 10…") (D2).                                       | M        |
| FR-26 | When the countdown reaches zero, the board clears and a new game starts automatically. No confirmation is needed. | M        |
| FR-27 | The first move in each new game follows the rule in A1: the first move alternates between players.                | M        |
| FR-28 | The scorecard is updated at the moment the game ends, before the countdown starts.                                | M        |
| FR-29 | If a player disconnects during the countdown, the next game does not start until both players are back (FR-30).   | M        |

### 6.6 Disconnect and reconnect

| ID    | Requirement                                                                                                                                                          | Priority |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-30 | If a player's connection drops (closed browser, network loss, device sleep), the game is paused and waits indefinitely (D4).                                         | M        |
| FR-31 | The remaining player sees a notice "Waiting for [name] to reconnect" and cannot place marks.                                                                         | M        |
| FR-32 | When the disconnected player returns (by reopening the page or refreshing it), they are put back in their seat with the board, scores, and timers as they were (D6). | M        |
| FR-33 | Returning players are identified by a session token kept in the browser, so they do not need to type the room code again.                                            | M        |
| FR-34 | If a player returns to a room whose seat has been taken by someone else (only possible after A5), they are shown "This room is full."                                | M        |

### 6.7 Scorecard

| ID    | Requirement                                                                                         | Priority |
| ----- | --------------------------------------------------------------------------------------------------- | -------- |
| FR-35 | A scorecard shows each player's display name and mark, and their number of wins.                    | M        |
| FR-36 | The scorecard shows a separate count of draws (D7).                                                 | M        |
| FR-37 | The scorecard counts only completed games (win or draw). Abandoned or paused games are not counted. | M        |
| FR-38 | The scorecard shows the total number of games played in the room.                                   | S        |
| FR-39 | The scorecard is visible at all times in the room, including during the countdown and while paused. | M        |
| FR-40 | Scores persist for the life of the room and reset only when a new room is created (A13).            | M        |

### 6.8 Timers

| ID    | Requirement                                                                                                                        | Priority |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-41 | Each player has a visible timer showing the time they have spent in the room (D3).                                                 | M        |
| FR-42 | A combined total timer shows the sum of both players' time (D3).                                                                   | M        |
| FR-43 | Timers use the rules in A2 and A3: they run while the player is connected to the room, and pause while the player is disconnected. | M        |
| FR-44 | Timers are shown in `HH:MM:SS` (or `MM:SS` when under an hour).                                                                    | M        |
| FR-45 | Timers are kept accurate across page refreshes (the time already spent is not lost).                                               | M        |

### 6.9 Leaving and room lifecycle

| ID    | Requirement                                                                                                                                                                                                                                                   | Priority |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-46 | A **Leave room** button is available to both players at all times.                                                                                                                                                                                            | M        |
| FR-47 | When a player leaves, the other player is notified ("[Name] left the room") and the game is abandoned (A5, A6).                                                                                                                                               | M        |
| FR-48 | A room is deleted when both seats are empty (A5) or when there has been no user activity for 30 minutes (D11).                                                                                                                                                | M        |
| FR-49 | When a room is deleted, a player who tries to use its code sees "No room found with this code." (A15)                                                                                                                                                         | M        |
| FR-50 | Activity is counted only when the user does something on the page: mouse movement or click, touch, key press, or scroll. Switching tabs, minimising the window, or leaving the page idle does **not** count. Joining, resuming, and making a move also count. | M        |
| FR-51 | When a room is deleted for inactivity, both players (if still connected) see "This room was closed after 30 minutes of inactivity." and are returned to the home screen.                                                                                      | M        |

---

## 7. Non-Functional Requirements

| ID     | Category        | Requirement                                                                                                                                                            |
| ------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR-01 | Real-time       | Moves, turn changes, and score updates reach the other player within 1 second under normal conditions (both players on ordinary broadband).                            |
| NFR-02 | Availability    | The app must work whenever the server is running. No downtime target is set for v1.0.                                                                                  |
| NFR-03 | Usability       | A first-time user can create a room and understand the rules without help documentation.                                                                               |
| NFR-04 | Accessibility   | Keyboard-operable board (Tab and Enter/Space). Colour is never the only signal (turn and winner text are always shown). Text contrast meets WCAG AA.                   |
| NFR-05 | Responsiveness  | Layout works from 360 px width phones to large desktop screens.                                                                                                        |
| NFR-06 | Security        | Room codes must be random and not guessable in practice. Join attempts are limited to 10 per minute per connection to stop code guessing.                              |
| NFR-07 | Privacy         | Only the display name is stored about a player. No email, phone, IP history, or cookies beyond the session token (FR-33).                                              |
| NFR-08 | Data retention  | Room data is kept in server memory only while the room exists (FR-48). It is lost on server restart. No long-term storage.                                             |
| NFR-09 | Scalability     | v1.0 targets a small number of concurrent rooms (under 500) on a single server process. Horizontal scaling is out of scope; a later version would need a shared store. |
| NFR-10 | Maintainability | Code is written in TypeScript with strict types on both client and server, and includes automated tests for the game rules (section 9 of the build spec).              |
| NFR-11 | Deployment      | The app runs as one backend service that also serves the built web client. No external services are required.                                                          |

---

## 8. Acceptance Criteria (Key Scenarios)

Each scenario must pass before v1.0 is accepted.

| AC    | Scenario                                                                                                         | Expected result                                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| AC-01 | Creator creates a room                                                                                           | Room code appears; creator sees "Waiting for opponent".                                                           |
| AC-02 | Joiner enters valid code                                                                                         | Both screens show the same board, two names, and marks X and O.                                                   |
| AC-03 | Joiner enters invalid code                                                                                       | "No room found with this code." appears; no room is joined.                                                       |
| AC-04 | Third person joins a full room                                                                                   | "This room is full." appears.                                                                                     |
| AC-05 | Player clicks out of turn                                                                                        | Nothing changes on the board.                                                                                     |
| AC-06 | Player clicks an occupied cell                                                                                   | Nothing changes on the board.                                                                                     |
| AC-07 | Three in a row                                                                                                   | Winner is announced on both screens; winning cells highlighted; score increases by one for the winner.            |
| AC-08 | Board full, no winner                                                                                            | "It's a draw!" on both screens; draw count increases by one.                                                      |
| AC-09 | Game ends                                                                                                        | 10-second countdown appears on both screens; new board starts automatically; first move alternates.               |
| AC-10 | Turn highlight                                                                                                   | Only the active player's panel is highlighted; text says whose turn it is.                                        |
| AC-11 | Player refreshes the page mid-game                                                                               | Player returns to the same seat, same board, same scores, and timer continues without losing time.                |
| AC-12 | Player closes the browser mid-game                                                                               | Game shows "Waiting for [name] to reconnect" on the other screen. Board does not change until the player returns. |
| AC-13 | Player returns after a long disconnect                                                                           | Game resumes exactly where it stopped.                                                                            |
| AC-14 | Player clicks Leave room                                                                                         | Other player is notified and the game is abandoned; if both have left, the room no longer accepts the code.       |
| AC-15 | Both players disconnected for 30 minutes                                                                         | Room is deleted; its code is rejected (FR-49).                                                                    |
| AC-16 | Both players connected but idle (no mouse, key, touch, or scroll) for 30 minutes, for example browsers minimised | Room is deleted; both players are returned to home with the inactivity message (FR-51).                           |
| AC-17 | One player disconnected for longer than 30 minutes, the other player keeps interacting with the page             | Room stays open. The disconnected player can still return with the room code and resume (FR-32).                  |
| AC-18 | Timers                                                                                                           | Each player's time and the combined total update every second and do not count time while disconnected.           |
| AC-19 | Mobile phone                                                                                                     | All controls usable at 360 px width; board cells at least 44 px tall.                                             |
| AC-20 | Two browser windows as two players                                                                               | Real-time sync works in both windows, including on different networks.                                            |

---

## 9. Error Messages (Standard Text)

| Situation                  | Message                                                |
| -------------------------- | ------------------------------------------------------ |
| Room code not found        | No room found with this code.                          |
| Room full                  | This room is full.                                     |
| Display name missing       | Please enter your name.                                |
| Display name too long      | Name must be 20 characters or fewer.                   |
| Opponent disconnected      | Waiting for [name] to reconnect.                       |
| Opponent left              | [Name] left the room. The game has ended.              |
| Connection lost (own side) | Connection lost. Trying to reconnect…                  |
| Server unavailable         | We could not reach the game server. Please try again.  |
| Join rate limit            | Too many attempts. Please wait a minute and try again. |

---

## 10. Open Questions (for the product owner)

These do not block the build, because a default is already in section 5.1. They should be answered before release.

| ID   | Question                                                                                                                                                                                   | Default if not answered                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| OQ-1 | Confirm A1 (first move alternates) or change to "loser starts".                                                                                                                            | Alternate.                                     |
| OQ-2 | Confirm the timer rules in A2 and A3.                                                                                                                                                      | As written.                                    |
| OQ-3 | Is the 3-second start countdown (FR-11) wanted, or should the first game start immediately?                                                                                                | Include it.                                    |
| OQ-4 | Should the app show a "Copy invite message" with the code and a link, so the code can be pasted into WhatsApp? A link would need the server to know the room, which the code already does. | Copy code only.                                |
| OQ-5 | Should the room code also be shareable as a link (e.g. `/room/K7Q4MR`) so the other person just taps it?                                                                                   | No for v1.0. Code only. Revisit after release. |
| OQ-6 | Who may leave the game when it is paused? Should there be an option for the remaining player to "End game and start a new room"?                                                           | Only the Leave room button (A5).               |
| OQ-7 | Should a player be able to rename themselves during a session?                                                                                                                             | No.                                            |
| OQ-8 | Dark mode required?                                                                                                                                                                        | No (light theme only in v1.0).                 |

---

## 11. Traceability

| Business goal (section 1)             | Requirements                   |
| ------------------------------------- | ------------------------------ |
| Start a game in under 60 seconds      | FR-01 to FR-07, FR-10, NFR-03  |
| Shared, consistent board in real time | FR-09, FR-12 to FR-20, NFR-01  |
| Simple and understandable play        | FR-21 to FR-24, NFR-03, NFR-04 |
| Running score and time                | FR-35 to FR-45                 |
| Reliable through browser issues       | FR-30 to FR-34, AC-11 to AC-13 |
