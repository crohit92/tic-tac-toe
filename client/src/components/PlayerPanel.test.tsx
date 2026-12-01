import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PlayerPanel } from "./PlayerPanel";

afterEach(() => {
  cleanup();
});

function panel(label: string): HTMLElement {
  return screen.getByRole("region", { name: label });
}

describe("PlayerPanel", () => {
  it("shows the name, mark and wins of a player", () => {
    render(<PlayerPanel name="Sam" mark="O" wins={2} isYou={false} active={false} />);
    const section = panel("Sam panel");
    expect(section.textContent).toContain("Sam");
    expect(section.textContent).toContain("Mark O");
    expect(section.textContent).toContain("2 wins");
  });

  it("shows the personal time when one is given", () => {
    render(<PlayerPanel name="Sam" mark="O" wins={0} isYou={false} active={false} time="01:05" />);
    expect(panel("Sam panel").textContent).toContain("Time: 01:05");
  });

  it("uses the singular for one win", () => {
    render(<PlayerPanel name="Sam" mark="O" wins={1} isYou={false} active={false} />);
    expect(panel("Sam panel").textContent).toContain("1 win");
  });

  it("marks the viewer's own panel as (you)", () => {
    render(<PlayerPanel name="Radha" mark="X" wins={0} isYou active={false} />);
    expect(panel("Radha panel").textContent).toContain("(you)");
  });

  it("says No mark yet before a mark is assigned", () => {
    render(<PlayerPanel name="Sam" mark={null} wins={0} isYou={false} active={false} />);
    expect(panel("Sam panel").textContent).toContain("No mark yet");
  });

  it("gives the active panel a 4 px coloured border and the label 'Your turn' for the viewer", () => {
    render(<PlayerPanel name="Radha" mark="X" wins={0} isYou active />);
    const section = panel("Radha panel");
    expect(section.dataset.active).toBe("true");
    expect(section.style.borderWidth).toBe("4px");
    expect(section.style.borderStyle).toBe("solid");
    expect(section.style.borderColor).toBe("rgb(37, 99, 235)");
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("labels the opponent's active panel as '[Name]'s turn'", () => {
    render(<PlayerPanel name="Sam" mark="O" wins={0} isYou={false} active />);
    expect(panel("Sam panel").dataset.active).toBe("true");
    expect(screen.getByText("Sam's turn")).toBeTruthy();
  });

  it("shows a grey border and no turn label when the panel is not active", () => {
    render(<PlayerPanel name="Sam" mark="O" wins={0} isYou={false} active={false} />);
    const section = panel("Sam panel");
    expect(section.dataset.active).toBe("false");
    expect(section.style.borderColor).toBe("rgb(212, 212, 216)");
    expect(screen.queryByText(/turn$/)).toBeNull();
    expect(screen.queryByText("Your turn")).toBeNull();
  });
});
