import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InactivityWarning } from "./InactivityWarning";

afterEach(() => {
  cleanup();
});

describe("InactivityWarning (build spec 8.3)", () => {
  it("says how many minutes remain, in a polite status region", () => {
    render(<InactivityWarning minutesLeft={5} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe(
      "This room will close in 5 minutes unless you interact with the page.",
    );
  });

  it("uses the singular for one minute", () => {
    render(<InactivityWarning minutesLeft={1} />);
    expect(screen.getByRole("status").textContent).toContain("in 1 minute unless");
  });
});
