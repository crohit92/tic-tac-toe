// The 3x3 board (build spec 8.2, 8.3, 8.5). Presentational: it receives its state as props.
import type { JSX } from "react";
import type { Board as BoardCells, Mark, RoomPhase } from "../../../shared/src/protocol";
import { CELL_BORDER, INK, PAPER, WIN_BORDER, WIN_FILL } from "../lib/palette";

export interface BoardProps {
  // Null until game 1 starts. The board is then drawn empty and disabled (8.3 waiting and starting).
  cells: BoardCells | null;
  turn: Mark | null;
  myMark: Mark | null;
  phase: RoomPhase;
  // Board indexes (0..8) of the winning line, or null when there is no win.
  winningLine: readonly number[] | null;
  onMove: (index: number) => void;
}

const EMPTY_CELLS: BoardCells = [null, null, null, null, null, null, null, null, null];

// A cell is playable only in the playing phase, on this player's turn, and when it is empty (8.2).
export function canPlayCell(
  props: Pick<BoardProps, "phase" | "turn" | "myMark">,
  cell: Mark | null,
): boolean {
  return (
    props.phase === "playing" &&
    props.myMark !== null &&
    props.turn === props.myMark &&
    cell === null
  );
}

function cellLabel(index: number, cell: Mark | null, winning: boolean): string {
  const row = Math.floor(index / 3) + 1;
  const column = (index % 3) + 1;
  const content = cell ?? "empty";
  return `Row ${row}, column ${column}, ${content}${winning ? ", winning cell" : ""}`;
}

export function Board(props: BoardProps): JSX.Element {
  const cells = props.cells ?? EMPTY_CELLS;
  const winning = new Set(props.winningLine ?? []);

  return (
    <div
      role="group"
      aria-label="Board"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(3, 1fr)",
        gap: "8px",
        width: "100%",
        maxWidth: "360px",
      }}
    >
      {cells.map((cell, index) => {
        const isWinning = winning.has(index);
        const enabled = canPlayCell(props, cell);
        return (
          <button
            key={index}
            type="button"
            disabled={!enabled}
            aria-label={cellLabel(index, cell, isWinning)}
            data-winning={isWinning ? "true" : undefined}
            onClick={() => props.onMove(index)}
            style={{
              minHeight: "44px",
              aspectRatio: "1",
              fontSize: "2rem",
              fontWeight: 700,
              cursor: enabled ? "pointer" : "default",
              background: isWinning ? WIN_FILL : PAPER,
              border: isWinning ? `3px solid ${WIN_BORDER}` : `2px solid ${CELL_BORDER}`,
              borderRadius: "8px",
              color: INK,
            }}
          >
            {cell ?? ""}
          </button>
        );
      })}
    </div>
  );
}
