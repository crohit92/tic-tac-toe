// Builds a RoomView for tests. Defaults describe a live game where it is X's turn and the viewer is X.
import type { RoomView } from "../../../shared/src/protocol";

export function makeView(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: "ABCDEF",
    phase: "playing",
    you: { seat: "A", name: "Radha", mark: "X" },
    opponent: { seat: "B", name: "Sam", mark: "O", connected: true },
    board: [null, null, null, null, null, null, null, null, null],
    turn: "X",
    gameStatus: "in_progress",
    winner: null,
    winningLine: null,
    scores: {
      A: { name: "Radha", mark: "X", wins: 0 },
      B: { name: "Sam", mark: "O", wins: 0 },
      draws: 0,
      gamesCompleted: 0,
    },
    timers: {
      A: { totalMs: 0, running: true },
      B: { totalMs: 0, running: false },
      combinedMs: 0,
      serverNow: 0,
    },
    nextGameAt: null,
    pausedFor: null,
    inactivityDeadline: 0,
    ...overrides,
  };
}
