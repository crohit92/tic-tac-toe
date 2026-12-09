# ADR 0009: Shared library: computer opponent

- **Status:** Accepted
- **Date:** 2026-12-09
- **Module:** `packages/shared` (AI)
- **Sources:** `01-requirements.md` D5, D6, FR-21, FR-24, NFR-04; AC-09

## Context

D5 defines three levels: Easy picks a random legal move. Medium picks the best move about half the time and a random one otherwise. Hard is unbeatable, using minimax. The computer runs in the browser (D6), works offline (FR-24), and must be testable without real randomness (NFR-04). AC-09 requires an exhaustive test that Hard never loses.

## Decision

The computer opponent is a pure function in `packages/shared/src/ai/`:

```ts
type Difficulty = "easy" | "medium" | "hard";
function chooseMove(game: Game, difficulty: Difficulty, random: Random): number;
```

It is called only when `game.outcome` is `null`, and it plays `game.toMove`. It returns a cell index from `legalMoves(game.board)`. It never modifies `game`.

| Level | Algorithm |
|---|---|
| `easy` | `moves[random.int(moves.length)]`, where `moves = legalMoves(board)`. |
| `medium` | `random.int(2) === 0` → the `hard` move; otherwise the `easy` move. That is one call to `random.int(2)`, followed only on the easy branch by one call to `random.int(moves.length)`. |
| `hard` | Full-depth minimax (`bestMove`, below). It does not use `random`. |

`bestMove(game)`:

- The score of a finished position is `+(10 - depth)` for a win by the player to move at the root, `-(10 - depth)` for a loss, and `0` for a draw. `depth` counts moves from the root. Higher scores therefore prefer faster wins and slower losses.
- Search all legal moves. Ties are broken by the **lowest cell index**, so the result is deterministic.
- Results are cached in a module-level `Map` from a board key (9 characters, plus the mark to move) to the best move and score. The cache is filled lazily. It is an internal speed-up and does not change results, so the function stays pure from the caller's point of view. There are fewer than 6,000 reachable positions, so the cache stays small.

The **move delay** (300–600 ms, A11) is not part of the AI. The vs-Computer controller adds it (ADR 0015), so the AI stays synchronous and pure.

### Tests

- **Hard never loses (AC-09):** a test explores every human move sequence in **four combinations**, because the first mover alternates between marks from game 2 on (A2, A9, ADR 0015):

  | Start | Computer plays | Computer moves |
  |---|---|---|
  | `newGame("X")` | X | first |
  | `newGame("X")` | O | second |
  | `newGame("O")` | O | first |
  | `newGame("O")` | X | second |

  In each, it checks that no game reaches an outcome where the human wins. It also checks that Hard against Hard ends in a draw from both `newGame("X")` and `newGame("O")`.
- **Side to move comes from `game.toMove`.** `chooseMove` and `bestMove` never infer the side to move from mark counts, because in an O-first game equal counts mean O to move. The O-first combinations above fail if they do.
- Hard takes an immediate win when one exists, and blocks an immediate loss otherwise.
- Easy returns only legal moves, and with a scripted `FakeRandom` it returns the expected index.
- Medium with `FakeRandom` returning `0` matches Hard; returning `1` then `k` matches Easy's `k`-th legal move.
- Each level returns within 50 ms on an empty board, measured in the test as a guard against an accidental exponential search with no cache.

## Alternatives considered

- **Hand-written rule list for Hard** (win, block, fork, centre, corner): fast, but it is easy to miss a fork, and it is harder to prove correct than an exhaustive search.
- **Precomputed move table:** fast and small, but generated code that must be regenerated and trusted. Minimax with a cache is just as fast after the first call.
- **Medium as limited-depth minimax:** strength would depend on the position in ways that are hard to describe. D5 defines Medium as a 50/50 mix, so the code follows that.
- **Random tie-breaking in Hard:** more varied play, but it makes Hard nondeterministic for no requirement. Easy and Medium already add variety.

## Consequences

- AC-09's guarantee is proven by an exhaustive test, not by sampling.
- The same function can drive both the browser opponent and, if ever needed, a server opponent.
- **Negative:** Hard always plays the same game against the same human moves. That is acceptable for an "unbeatable" level.
- **Negative:** the module-level cache is shared state. It holds only derived, immutable results, so it cannot change behaviour, but reviewers must not add anything else to it.
