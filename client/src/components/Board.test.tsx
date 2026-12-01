import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Board as BoardCells, Mark, RoomPhase } from "../../../shared/src/protocol";
import { Board, type BoardProps } from "./Board";

const EMPTY: BoardCells = [null, null, null, null, null, null, null, null, null];
// X at 0 and 4, O at 1: a partly played board.
const MID_GAME: BoardCells = ["X", "O", null, null, "X", null, null, null, null];

function renderBoard(overrides: Partial<BoardProps> = {}) {
  const onMove = vi.fn<(index: number) => void>();
  const props: BoardProps = {
    cells: MID_GAME,
    turn: "X",
    myMark: "X",
    phase: "playing",
    winningLine: null,
    onMove,
    ...overrides,
  };
  render(<Board {...props} />);
  return { onMove };
}

function cell(label: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name: label });
}

afterEach(() => {
  cleanup();
});

describe("Board", () => {
  it("renders nine buttons in a 3x3 grid with row and column labels", () => {
    renderBoard();
    expect(screen.getAllByRole("button")).toHaveLength(9);
    expect(screen.getByRole("group", { name: "Board" })).toBeTruthy();
    expect(cell("Row 1, column 1, X")).toBeTruthy();
    expect(cell("Row 1, column 2, O")).toBeTruthy();
    expect(cell("Row 3, column 3, empty")).toBeTruthy();
  });

  it("shows each mark as text inside its cell", () => {
    renderBoard();
    expect(cell("Row 1, column 1, X").textContent).toBe("X");
    expect(cell("Row 1, column 2, O").textContent).toBe("O");
    expect(cell("Row 1, column 3, empty").textContent).toBe("");
  });

  it("enables only empty cells on my turn in the playing phase", () => {
    renderBoard();
    expect(cell("Row 1, column 3, empty").disabled).toBe(false);
    expect(cell("Row 3, column 3, empty").disabled).toBe(false);
    expect(cell("Row 1, column 1, X").disabled).toBe(true);
    expect(cell("Row 1, column 2, O").disabled).toBe(true);
  });

  it("disables every cell when it is not my turn", () => {
    renderBoard({ turn: "O", myMark: "X" });
    for (const button of screen.getAllByRole("button")) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("calls onMove with the index of an enabled cell, and not for a disabled one", () => {
    const { onMove } = renderBoard();
    fireEvent.click(cell("Row 1, column 3, empty"));
    expect(onMove).toHaveBeenCalledWith(2);

    fireEvent.click(cell("Row 1, column 1, X"));
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("disables every cell for a viewer without a mark", () => {
    renderBoard({ myMark: null, turn: "X" });
    for (const button of screen.getAllByRole("button")) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });

  // Build spec 8.3 visual states for the board.
  const inactivePhases: { phase: RoomPhase; cells: BoardCells | null; turn: Mark | null }[] = [
    { phase: "waiting_for_opponent", cells: null, turn: null },
    { phase: "starting", cells: EMPTY, turn: "X" },
    { phase: "game_over_countdown", cells: MID_GAME, turn: null },
    { phase: "paused_disconnect", cells: MID_GAME, turn: "X" },
  ];

  it.each(inactivePhases)(
    "is empty or frozen and fully disabled in $phase",
    ({ phase, cells, turn }) => {
      renderBoard({ phase, cells, turn, myMark: "X" });
      for (const button of screen.getAllByRole("button")) {
        expect((button as HTMLButtonElement).disabled).toBe(true);
      }
    },
  );

  it("draws an empty, disabled board while waiting for an opponent (cells null)", () => {
    renderBoard({ phase: "waiting_for_opponent", cells: null, turn: null, myMark: "X" });
    expect(screen.getAllByRole("button").every((b) => b.textContent === "")).toBe(true);
    expect(cell("Row 2, column 2, empty").disabled).toBe(true);
  });

  it("keeps the final board visible and disabled after a win, highlighting the winning cells", () => {
    const won: BoardCells = ["X", "O", null, "O", "X", null, null, null, "X"];
    renderBoard({
      phase: "game_over_countdown",
      cells: won,
      turn: null,
      winningLine: [0, 4, 8],
    });
    const winningCell = cell("Row 1, column 1, X, winning cell");
    expect(winningCell.dataset.winning).toBe("true");
    expect(winningCell.style.background).toBe("rgb(220, 252, 231)");
    expect(cell("Row 2, column 2, X, winning cell").dataset.winning).toBe("true");
    expect(cell("Row 3, column 3, X, winning cell").dataset.winning).toBe("true");
    expect(cell("Row 1, column 2, O").dataset.winning).toBeUndefined();
    expect(cell("Row 1, column 2, O").style.background).toBe("rgb(255, 255, 255)");
  });

  it("draws an empty, disabled board in the starting phase (build spec 8.3)", () => {
    renderBoard({ phase: "starting", cells: null, turn: null, myMark: "X" });
    expect(screen.getAllByRole("button").every((b) => b.textContent === "")).toBe(true);
    for (const button of screen.getAllByRole<HTMLButtonElement>("button")) {
      expect(button.disabled).toBe(true);
    }
  });

  it("freezes the marks and disables every cell while paused for a reconnect (build spec 8.3)", () => {
    const { onMove } = renderBoard({
      phase: "paused_disconnect",
      cells: MID_GAME,
      turn: "X",
      myMark: "X",
    });
    for (const button of screen.getAllByRole<HTMLButtonElement>("button")) {
      expect(button.disabled).toBe(true);
    }
    fireEvent.click(cell("Row 1, column 3, empty"));
    expect(onMove).not.toHaveBeenCalled();
    expect(cell("Row 1, column 1, X").textContent).toBe("X");
    expect(cell("Row 1, column 2, O").textContent).toBe("O");
  });

  it("highlights nothing for a draw", () => {
    const drawn: BoardCells = ["X", "O", "X", "X", "O", "O", "O", "X", "X"];
    renderBoard({ phase: "game_over_countdown", cells: drawn, turn: null, winningLine: null });
    for (const button of screen.getAllByRole("button")) {
      expect(button.getAttribute("data-winning")).toBeNull();
    }
  });
});
