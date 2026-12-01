import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GameStatus, Mark, RoomPhase } from "../../../shared/src/protocol";
import { TurnBanner, type TurnBannerProps } from "./TurnBanner";

const RADHA = { name: "Radha", mark: "X" as Mark };
const SAM = { name: "Sam", mark: "O" as Mark };

function banner(overrides: Partial<TurnBannerProps> = {}): void {
  const props: TurnBannerProps = {
    phase: "playing",
    code: "ABCDEF",
    you: RADHA,
    opponent: SAM,
    turn: "X",
    gameStatus: "in_progress",
    winner: null,
    nextGameNumber: 1,
    secondsLeft: null,
    pausedFor: null,
    ...overrides,
  };
  render(<TurnBanner {...props} />);
}

function status(): HTMLElement {
  return screen.getByRole("status");
}

afterEach(() => {
  cleanup();
});

// Build spec 8.3 banner column, one case per state.
describe("TurnBanner", () => {
  it("announces changes politely through a status region", () => {
    banner();
    expect(status().getAttribute("aria-live")).toBe("polite");
  });

  it("waiting_for_opponent: asks the first player to share the room code", () => {
    banner({
      phase: "waiting_for_opponent",
      opponent: null,
      turn: null,
      you: { name: "Radha", mark: null },
    });
    expect(status().textContent).toContain("Waiting for opponent. Share code ABCDEF.");
  });

  it("starting: shows the game number and the countdown when one is running", () => {
    banner({ phase: "starting", turn: null, nextGameNumber: 2, secondsLeft: 3 });
    expect(status().textContent).toContain("Game 2 starts in 3…");
  });

  it("starting: says the game is starting when no countdown is running", () => {
    banner({ phase: "starting", turn: null, secondsLeft: null });
    expect(status().textContent).toContain("Game 1 is starting…");
  });

  it("playing: says 'Your turn' with the viewer's mark on the viewer's turn", () => {
    banner({ turn: "X" });
    expect(status().textContent).toContain("Your turn (X)");
  });

  it("playing: says '[Name]'s turn' with the mark on the opponent's turn", () => {
    banner({ turn: "O" });
    expect(status().textContent).toContain("Sam's turn (O)");
    expect(status().textContent).not.toContain("Your turn");
  });

  it("playing: falls back to 'Opponent' when the opponent is not known", () => {
    banner({ turn: "O", opponent: null });
    expect(status().textContent).toContain("Opponent's turn (O)");
  });

  it("playing: shows a neutral line when no turn is set", () => {
    banner({ turn: null });
    expect(status().textContent).toContain("Game in progress");
  });

  it("game_over_countdown: names the winner and counts down to the next game", () => {
    banner({
      phase: "game_over_countdown",
      gameStatus: "won",
      winner: "X",
      turn: null,
      secondsLeft: 10,
    });
    expect(status().textContent).toContain("Radha wins!");
    expect(status().textContent).toContain("Next game in 10…");
  });

  it("game_over_countdown: names the opponent when the opponent won", () => {
    banner({
      phase: "game_over_countdown",
      gameStatus: "won",
      winner: "O",
      turn: null,
      secondsLeft: 4,
    });
    expect(status().textContent).toContain("Sam wins!");
    expect(status().textContent).toContain("Next game in 4…");
  });

  it("game_over_countdown: falls back to 'Opponent' when the opponent is not known", () => {
    banner({
      phase: "game_over_countdown",
      gameStatus: "won",
      winner: "O",
      opponent: null,
      turn: null,
    });
    expect(status().textContent).toContain("Opponent wins!");
  });

  it("game_over_countdown: says it is a draw", () => {
    banner({ phase: "game_over_countdown", gameStatus: "draw", turn: null, secondsLeft: 10 });
    expect(status().textContent).toContain("It's a draw!");
    expect(status().textContent).toContain("Next game in 10…");
  });

  it("game_over_countdown: has no countdown line when none is running", () => {
    banner({ phase: "game_over_countdown", gameStatus: "draw", turn: null, secondsLeft: null });
    expect(status().textContent).not.toContain("Next game in");
  });

  it("game_over_countdown: gives a neutral headline for an abandoned game", () => {
    banner({ phase: "game_over_countdown", gameStatus: "abandoned" as GameStatus, turn: null });
    expect(status().textContent).toContain("This game has ended.");
  });

  it("paused_disconnect: names the player being waited for, with a spinner", () => {
    banner({ phase: "paused_disconnect", turn: "X", pausedFor: { name: "Sam" } });
    expect(status().textContent).toContain("Paused: waiting for Sam to reconnect");
    const spinner = status().querySelector("svg");
    expect(spinner).not.toBeNull();
    expect(spinner?.getAttribute("aria-hidden")).toBe("true");
  });

  it("paused_disconnect: falls back to 'the other player' when the name is not known", () => {
    banner({ phase: "paused_disconnect", turn: "X", pausedFor: null });
    expect(status().textContent).toContain("Paused: waiting for the other player to reconnect");
  });

  it.each<RoomPhase>(["waiting_for_opponent", "starting", "playing", "game_over_countdown"])(
    "shows no spinner in %s",
    (phase) => {
      banner({ phase, opponent: phase === "waiting_for_opponent" ? null : SAM });
      expect(status().querySelector("svg")).toBeNull();
    },
  );
});
