// One player's panel (build spec 8.2). The active player gets a 4 px coloured border and a text label,
// so the turn is shown by shape and words, not colour alone (FR-22, FR-23, AC-10).
import type { JSX } from "react";
import type { Mark } from "../../../shared/src/protocol";

export interface PlayerPanelProps {
  name: string;
  mark: Mark | null;
  wins: number;
  isYou: boolean;
  // True when it is this player's turn to move.
  active: boolean;
  // The player's time in the room, already formatted (FR-41). Shown when given.
  time?: string;
}

const ACTIVE_BORDER = "#2563eb";
const IDLE_BORDER = "#d4d4d8";

// "Your turn" for the viewer, "[Name]'s turn" for the opponent (FR-23).
export function turnLabel(name: string, isYou: boolean): string {
  return isYou ? "Your turn" : `${name}'s turn`;
}

export function PlayerPanel(props: PlayerPanelProps): JSX.Element {
  const winsText = props.wins === 1 ? "1 win" : `${props.wins} wins`;

  return (
    <section
      aria-label={`${props.name} panel`}
      data-active={props.active ? "true" : "false"}
      style={{
        flex: "1 1 160px",
        border: `4px solid ${props.active ? ACTIVE_BORDER : IDLE_BORDER}`,
        borderRadius: "8px",
        padding: "12px",
        background: "#ffffff",
        color: "#18181b",
      }}
    >
      <p style={{ margin: 0, fontWeight: 700 }}>
        {props.name}
        {props.isYou ? <span> (you)</span> : null}
      </p>
      <p style={{ margin: "4px 0" }}>
        {props.mark === null ? "No mark yet" : `Mark ${props.mark}`}
      </p>
      <p style={{ margin: "4px 0" }}>{winsText}</p>
      {props.time !== undefined ? <p style={{ margin: "4px 0" }}>Time: {props.time}</p> : null}
      {props.active ? (
        <p style={{ margin: "8px 0 0", fontWeight: 700, color: ACTIVE_BORDER }}>
          {turnLabel(props.name, props.isYou)}
        </p>
      ) : null}
    </section>
  );
}
