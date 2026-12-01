// The turn banner above the board (build spec 8.2 and the banner column of 8.3). Presentational.
// It states what happens next in words (FR-21, FR-23, FR-24), and announces changes politely (8.5).
import type { JSX } from "react";
import type { GameStatus, Mark, RoomPhase } from "../../../shared/src/protocol";
import { INK } from "../lib/palette";

export interface BannerPlayer {
  name: string;
  mark: Mark | null;
}

export interface TurnBannerProps {
  phase: RoomPhase;
  code: string;
  you: BannerPlayer;
  opponent: BannerPlayer | null;
  turn: Mark | null;
  gameStatus: GameStatus | null;
  winner: Mark | null;
  // Number of the game that is next to start (games completed so far + 1).
  nextGameNumber: number;
  // Whole seconds until the next game, or null when no countdown is running.
  secondsLeft: number | null;
  pausedFor: { name: string } | null;
}

interface BannerContent {
  headline: string;
  detail: string | null;
  spinner: boolean;
}

function opponentName(opponent: BannerPlayer | null): string {
  return opponent?.name ?? "Opponent";
}

function winnerName(props: TurnBannerProps): string {
  if (props.winner === props.you.mark) return props.you.name;
  return opponentName(props.opponent);
}

// Pure text rules for each phase in build spec 8.3. Kept separate so the wording is one place.
export function bannerContent(props: TurnBannerProps): BannerContent {
  const countdown = props.secondsLeft === null ? null : `${props.secondsLeft}…`;

  switch (props.phase) {
    case "waiting_for_opponent":
      return {
        headline: `Waiting for opponent. Share code ${props.code}.`,
        detail: null,
        spinner: false,
      };
    case "starting":
      return {
        headline:
          countdown === null
            ? `Game ${props.nextGameNumber} is starting…`
            : `Game ${props.nextGameNumber} starts in ${countdown}`,
        detail: null,
        spinner: false,
      };
    case "playing": {
      if (props.turn === null)
        return { headline: "Game in progress", detail: null, spinner: false };
      const headline =
        props.turn === props.you.mark
          ? `Your turn (${props.turn})`
          : `${opponentName(props.opponent)}'s turn (${props.turn})`;
      return { headline, detail: null, spinner: false };
    }
    case "game_over_countdown": {
      let headline = "This game has ended.";
      if (props.gameStatus === "won" && props.winner !== null) {
        headline = `${winnerName(props)} wins!`;
      } else if (props.gameStatus === "draw") {
        headline = "It's a draw!";
      }
      return {
        headline,
        detail: countdown === null ? null : `Next game in ${countdown}`,
        spinner: false,
      };
    }
    case "paused_disconnect":
      return {
        headline: props.pausedFor
          ? `Paused: waiting for ${props.pausedFor.name} to reconnect`
          : "Paused: waiting for the other player to reconnect",
        detail: null,
        spinner: true,
      };
  }
}

// A small inline spinner. It is decorative: the banner text already says what is happening.
function Spinner(): JSX.Element {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeOpacity="0.25"
      />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="3">
        <animateTransform
          attributeName="transform"
          type="rotate"
          from="0 12 12"
          to="360 12 12"
          dur="1s"
          repeatCount="indefinite"
        />
      </path>
    </svg>
  );
}

export function TurnBanner(props: TurnBannerProps): JSX.Element {
  const content = bannerContent(props);

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: "flex",
        alignItems: "center",
        gap: "8px",
        fontSize: "1.25rem",
        color: INK,
      }}
    >
      {content.spinner ? <Spinner /> : null}
      <div>
        <p style={{ margin: 0, fontWeight: 700 }}>{content.headline}</p>
        {content.detail === null ? null : <p style={{ margin: "4px 0 0" }}>{content.detail}</p>}
      </div>
    </div>
  );
}
