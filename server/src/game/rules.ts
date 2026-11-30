// Pure game rules: win lines, legal move checks, move application, draw detection and
// first-move alternation. Sources: build spec 4.2, module architecture 4.1, ADR 0004, FR-13 to FR-17, A1.
//
// This module has no I/O, no clock and no randomness. It imports only from shared/ (ENG-44).
import {
  BOARD_SIZE,
  type Board,
  type ErrorCode,
  type GameStatus,
  type Mark,
} from "../../../shared/src/protocol";

// The 8 standard lines: 3 rows, 3 columns, 2 diagonals. Board indices are row-major (0..8).
export const WIN_LINES: readonly [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export interface RuleState {
  board: Board;
  turn: Mark;
  status: GameStatus;
}

export interface MoveResult {
  board: Board;
  winner: Mark | null;
  winningLine: [number, number, number] | null;
  draw: boolean;
}

// Returns the reason the move is illegal, or null when it is legal.
// Checks run in this order: index range, game active, turn, empty cell.
export function legalMove(state: RuleState, index: number, mark: Mark): ErrorCode | null {
  if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
    return "INVALID_PAYLOAD";
  }
  if (state.status !== "in_progress") {
    return "GAME_NOT_ACTIVE";
  }
  if (mark !== state.turn) {
    return "NOT_YOUR_TURN";
  }
  if (state.board[index] !== null) {
    return "CELL_TAKEN";
  }
  return null;
}

// Places a mark and returns a new board. The input board is not changed.
// Callers must check legality with legalMove first.
export function applyMove(board: Board, index: number, mark: Mark): MoveResult {
  const next: Board = [...board];
  next[index] = mark;

  const winningLine = WIN_LINES.find((line) => line.every((i) => next[i] === mark)) ?? null;
  const winner = winningLine ? mark : null;
  // Draw: every cell is filled and no line was completed (FR-17).
  const draw = winner === null && next.every((cell) => cell !== null);

  return { board: next, winner, winningLine, draw };
}

// The player who opened the previous game does not open the next one (A1: first move alternates).
// Kept as a single function so the rule can be changed in one place (OQ-1).
export function nextFirstMark(previous: Mark): Mark {
  return previous === "X" ? "O" : "X";
}
