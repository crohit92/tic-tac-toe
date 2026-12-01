import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClosedScreen } from "./ClosedScreen";

afterEach(() => {
  cleanup();
});

describe("ClosedScreen (build spec 8.1, FR-51)", () => {
  it("says the room was closed for inactivity", () => {
    render(<ClosedScreen onReturnHome={() => undefined} />);
    expect(screen.getByRole("status").textContent).toBe(
      "This room was closed after 30 minutes of inactivity.",
    );
  });

  it("returns home when the button is pressed", () => {
    const onReturnHome = vi.fn();
    render(<ClosedScreen onReturnHome={onReturnHome} />);
    fireEvent.click(screen.getByRole("button", { name: "Return to home" }));
    expect(onReturnHome).toHaveBeenCalledTimes(1);
  });
});
