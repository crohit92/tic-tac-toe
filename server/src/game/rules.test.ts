// Unit tests for the pure game rules (FR-13 to FR-17, A1, ADR 0004, ENG-24).
import { describe, expect, test } from "bun:test";
import type { Board, Cell, GameStatus, Mark } from "../../../shared/src/protocol";
import { applyMove, legalMove, nextFirstMark, WIN_LINES } from "./rules";

const EMPTY: Board = [null, null, null, null, null, null, null, null, null];

// Builds a board from a 9-character string: "X", "O" or "." for empty.
function board(cells: string): Board {
  return [...cells].map((c): Cell => (c === "." ? null : (c as Mark)));
}

const inProgress = (b: Board, turn: Mark) => ({ board: b, turn, status: "in_progress" as const });

describe("WIN_LINES", () => {
  test("contains exactly the 8 standard lines", () => {
    const expected: [number, number, number][] = [
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [0, 3, 6],
      [1, 4, 7],
      [2, 5, 8],
      [0, 4, 8],
      [2, 4, 6],
    ];
    expect(WIN_LINES.length).toBe(8);
    expect(WIN_LINES).toEqual(expected);
  });
});

describe("applyMove: win lines", () => {
  // Each line is filled with the mark, the last cell is placed by the move.
  for (const line of WIN_LINES) {
    test(`line ${line.join("-")} is a win`, () => {
      const [a, b, c] = line;
      let current = EMPTY;
      current = applyMove(current, a, "X").board;
      current = applyMove(current, b, "X").board;
      const result = applyMove(current, c, "X");
      expect(result.winner).toBe("X");
      expect(result.winningLine).toEqual(line);
      expect(result.draw).toBe(false);
    });
  }

  test("O can win as well as X", () => {
    const b0 = board("OO.XX....");
    const result = applyMove(b0, 2, "O");
    expect(result.winner).toBe("O");
    expect(result.winningLine).toEqual([0, 1, 2]);
  });

  test("two marks in a line is not a win", () => {
    const result = applyMove(board("XX......."), 5, "X");
    expect(result.winner).toBe(null);
    expect(result.winningLine).toBe(null);
  });

  test("a mark of the other player in the line is not a win", () => {
    // Cell 1 holds O, so row 0 is not a win for X.
    const result = applyMove(board("XO........."), 2, "X");
    expect(result.winner).toBe(null);
    expect(result.winningLine).toBe(null);
  });

  test("winning on the last empty cell is a win, not a draw", () => {
    // Only cell 8 is empty. X at 8 completes the diagonal 0-4-8.
    const result = applyMove(board("XOOOXXOX."), 8, "X");
    expect(result.board.every((c) => c !== null)).toBe(true);
    expect(result.winner).toBe("X");
    expect(result.winningLine).toEqual([0, 4, 8]);
    expect(result.draw).toBe(false);
  });
});

describe("applyMove: draw and in-progress", () => {
  test("full board with no line is a draw", () => {
    // X O X / X O O / O X . : placing X at 8 fills the board with no line.
    const result = applyMove(board("XOXXOOOX."), 8, "X");
    expect(result.board).toEqual(board("XOXXOOOXX"));
    expect(result.winner).toBe(null);
    expect(result.winningLine).toBe(null);
    expect(result.draw).toBe(true);
  });

  test("a move on an open board continues the game", () => {
    const result = applyMove(EMPTY, 4, "X");
    expect(result.winner).toBe(null);
    expect(result.winningLine).toBe(null);
    expect(result.draw).toBe(false);
    expect(result.board).toEqual(board("....X...."));
  });

  test("does not change the board it was given", () => {
    const original = [...EMPTY];
    applyMove(original, 0, "X");
    expect(original).toEqual(EMPTY);
  });
});

describe("legalMove", () => {
  test("a move on an empty cell by the player to move is legal", () => {
    expect(legalMove(inProgress(EMPTY, "X"), 0, "X")).toBe(null);
  });

  test("boundary indices 0 and 8 are legal when the cell is empty", () => {
    expect(legalMove(inProgress(EMPTY, "O"), 0, "O")).toBe(null);
    expect(legalMove(inProgress(EMPTY, "O"), 8, "O")).toBe(null);
  });

  test("index below 0 is refused as INVALID_PAYLOAD", () => {
    expect(legalMove(inProgress(EMPTY, "X"), -1, "X")).toBe("INVALID_PAYLOAD");
  });

  test("index 9 or more is refused as INVALID_PAYLOAD", () => {
    expect(legalMove(inProgress(EMPTY, "X"), 9, "X")).toBe("INVALID_PAYLOAD");
    expect(legalMove(inProgress(EMPTY, "X"), 100, "X")).toBe("INVALID_PAYLOAD");
  });

  test("non-integer index is refused as INVALID_PAYLOAD", () => {
    expect(legalMove(inProgress(EMPTY, "X"), 1.5, "X")).toBe("INVALID_PAYLOAD");
    expect(legalMove(inProgress(EMPTY, "X"), Number.NaN, "X")).toBe("INVALID_PAYLOAD");
  });

  test.each<GameStatus>(["won", "draw", "abandoned"])(
    "game status %p refuses the move as GAME_NOT_ACTIVE",
    (status) => {
      const state = { board: EMPTY, turn: "X" as Mark, status };
      expect(legalMove(state, 0, "X")).toBe("GAME_NOT_ACTIVE");
    },
  );

  test("an inactive game is reported before the turn and cell checks", () => {
    // The cell is occupied and it is X's turn, but the game is already over.
    const state = { board: board("O........"), turn: "X" as Mark, status: "won" as const };
    expect(legalMove(state, 0, "X")).toBe("GAME_NOT_ACTIVE");
  });

  test("a move by the player who is not to move is refused as NOT_YOUR_TURN", () => {
    expect(legalMove(inProgress(EMPTY, "X"), 0, "O")).toBe("NOT_YOUR_TURN");
    expect(legalMove(inProgress(EMPTY, "O"), 0, "X")).toBe("NOT_YOUR_TURN");
  });

  test("an occupied cell is refused as CELL_TAKEN for either mark", () => {
    const b = board("X........");
    expect(legalMove(inProgress(b, "O"), 0, "O")).toBe("CELL_TAKEN");
    expect(legalMove(inProgress(board("O........"), "X"), 0, "X")).toBe("CELL_TAKEN");
  });

  test("the turn check is reported before the cell check", () => {
    expect(legalMove(inProgress(board("X........"), "O"), 0, "X")).toBe("NOT_YOUR_TURN");
  });
});

describe("nextFirstMark (A1: first move alternates)", () => {
  test("X is followed by O", () => {
    expect(nextFirstMark("X")).toBe("O");
  });

  test("O is followed by X", () => {
    expect(nextFirstMark("O")).toBe("X");
  });

  test("alternates across consecutive games", () => {
    const opened: Mark[] = ["X"];
    for (let game = 1; game < 5; game++) {
      opened.push(nextFirstMark(opened[game - 1] as Mark));
    }
    expect(opened).toEqual(["X", "O", "X", "O", "X"]);
  });
});

describe("purity (no I/O, no clock, no randomness)", () => {
  test("the rules source does not reference I/O, clock or randomness, and imports only from shared", async () => {
    const source = await Bun.file(new URL("./rules.ts", import.meta.url)).text();
    const code = source
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n");

    const forbidden = [
      /\bDate\b/,
      /\bperformance\b/,
      /\bsetTimeout\b|\bsetInterval\b/,
      /Math\.random/,
      /\bcrypto\b/,
      /\bprocess\b/,
      /\bBun\b/,
      /\bfetch\b/,
      /\bconsole\b/,
      /\brequire\(/,
      /\bfs\b/,
    ];
    for (const pattern of forbidden) {
      expect(code).not.toMatch(pattern);
    }

    const specifiers = [...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(specifiers).toEqual(["../../../shared/src/protocol"]);
  });
});
