# ADR 0008: Shared library: pure game rules

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `packages/shared` (rules)
- **Sources:** `01-requirements.md` D6, D8, A2, A9, FR-13, FR-14, FR-15, FR-16, FR-21, FR-23, NFR-04, AR-1

## Context

The server applies the rules for online games (ADR 0003), and the browser applies them for vs-Computer games, which must work offline (D6, FR-24). Two copies of the rules would drift. The rules are small and well defined, and a mistake in them (a missed diagonal, a move accepted out of turn) breaks every game. So they must be in one place and easy to test exhaustively.

## Decision

The rules live in `packages/shared/src/rules/` and are **pure functions over immutable values**: no clock, no randomness, no I/O, no globals, no classes with hidden state. They may import only other files in the library, by relative path (AR-1).

### Types

```ts
type Mark = "X" | "O";
type Cell = Mark | null;
type Board = readonly Cell[];              // length 9, index = row * 3 + column
type Outcome =
  | { kind: "win"; mark: Mark; line: readonly [number, number, number] }
  | { kind: "draw" };
interface Game { board: Board; toMove: Mark; outcome: Outcome | null }
type MoveError = "OUT_OF_RANGE" | "CELL_TAKEN" | "NOT_YOUR_TURN" | "GAME_OVER";
```

### Functions

| Function | Behaviour |
|---|---|
| `WIN_LINES` | Constant: the 8 lines (3 rows, 3 columns, 2 diagonals) as index triples, in that order. |
| `emptyBoard()` | 9 `null` cells. |
| `newGame(firstMover: Mark): Game` | Empty board, `toMove = firstMover`, no outcome. |
| `legalMoves(board): number[]` | Indexes of empty cells in ascending order. Empty when the game is over. |
| `outcomeOf(board): Outcome \| null` | The first entry of `WIN_LINES` with three equal marks is a win. Otherwise a full board is a draw. Otherwise `null`. |
| `applyMove(game, index, mark): { ok: true; game } \| { ok: false; error: MoveError }` | Checks, in this order: game already over → `GAME_OVER`; `index` not an integer 0 to 8 → `OUT_OF_RANGE`; `mark !== game.toMove` → `NOT_YOUR_TURN`; cell occupied → `CELL_TAKEN`. Otherwise returns a new game with the mark placed, `outcome` computed, and `toMove` switched (unchanged once the game is over). The input is never modified. |
| `nextFirstMover(previousFirstMover: Mark): Mark` | The other mark (A2). The first move alternates after wins and draws alike. |
| `DEFAULT_REMATCH_COUNTDOWN_MS` | Constant `5000` (A1). The server uses it as the default for `REMATCH_COUNTDOWN_MS` (ADR 0012), and the vs-Computer controller uses it directly (ADR 0015). |

### Who uses the rules for what

- **First game:** X moves first (D8, A9). The caller passes `"X"` to `newGame`.
- **Later games:** the caller passes `nextFirstMover(previous)` (A2).
- **Seats and marks** are not part of the rules. The server maps a seat to a mark (ADR 0011). The vs-Computer controller maps the human and the computer to marks (ADR 0015).
- The server maps `MoveError` to protocol error codes (ADR 0006): `GAME_OVER` → `GAME_NOT_ACTIVE`, `NOT_YOUR_TURN` → `NOT_YOUR_TURN`, `CELL_TAKEN` → `CELL_TAKEN`. `OUT_OF_RANGE` cannot reach the rules from the network, because the schema rejects it first.

### Tests

- All 8 win lines for both marks; a board with two lines at once (the first in `WIN_LINES` order is reported); draws; each `MoveError` and the order of the checks; that `applyMove` never changes its input.
- A complete enumeration of every reachable game, starting from both `newGame("X")` and `newGame("O")` because the first mover alternates (A2), checks these invariants: the mark counts differ by at most one, and the first mover's count is never lower; there is never more than one winner; no move is accepted after an outcome.

## Alternatives considered

- **Rules in the server only:** the browser could not play vs Computer offline (D6, FR-24).
- **A `Game` class with methods that change it:** harder to compare before and after, and easy to change a stored game by accident. Pure functions over values make the store's copy rules (ADR 0005) simple.
- **Bitboards:** faster, but harder to read. Speed does not matter on a 3x3 board, apart from the AI search, which ADR 0009 handles.

## Consequences

- The server and the browser cannot disagree on the rules, because they run the same code.
- The rules can be tested completely, with no mocks.
- **Negative:** the browser bundle contains the rules. That gives no advantage to a cheater online, because the server checks every move (ADR 0003).
