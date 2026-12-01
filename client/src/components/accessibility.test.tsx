// Accessibility and layout rules for the room screen (build spec 8.2, 8.5; NFR-04, NFR-05, AC-19).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Board } from "./Board";
import { PlayerPanel } from "./PlayerPanel";
import { TurnBanner, type TurnBannerProps } from "./TurnBanner";

afterEach(() => {
  cleanup();
});

const BANNER: TurnBannerProps = {
  phase: "playing",
  code: "ABC123",
  you: { name: "Ada", mark: "X" },
  opponent: { name: "Bo", mark: "O" },
  turn: "X",
  gameStatus: null,
  winner: null,
  nextGameNumber: 1,
  secondsLeft: null,
  pausedFor: null,
};

describe("board cells", () => {
  it("are at least 44 px tall", () => {
    render(
      <Board
        cells={null}
        turn={null}
        myMark={null}
        phase="waiting_for_opponent"
        winningLine={null}
        onMove={() => undefined}
      />,
    );
    for (const cell of screen.getAllByRole("button")) {
      expect(cell.style.minHeight).toBe("44px");
    }
  });

  it("are named by row, column and content", () => {
    render(
      <Board
        cells={["X", null, null, null, null, null, null, null, "O"]}
        turn="X"
        myMark="X"
        phase="playing"
        winningLine={null}
        onMove={() => undefined}
      />,
    );
    expect(screen.getByRole("button", { name: "Row 1, column 1, X" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Row 1, column 2, empty" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Row 3, column 3, O" })).toBeTruthy();
  });
});

describe("turn banner", () => {
  it("is a polite live status region", () => {
    render(<TurnBanner {...BANNER} />);
    const banner = screen.getByRole("status");
    expect(banner.getAttribute("aria-live")).toBe("polite");
    expect(banner.textContent).toContain("Your turn (X)");
  });
});

describe("player panels", () => {
  it("show the active turn in words as well as the border", () => {
    render(<PlayerPanel name="Ada" mark="X" wins={0} isYou active time="00:10" />);
    const panel = screen.getByRole("region", { name: "Ada panel" });
    expect(panel.getAttribute("data-active")).toBe("true");
    expect(panel.textContent).toContain("Your turn");
  });
});
