import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyCodeButton } from "./CopyCodeButton";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CopyCodeButton (FR-03, build spec 8.2)", () => {
  it("copies the room code to the clipboard when clicked", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    render(<CopyCodeButton code="ABCDEF" prominent writeText={writeText} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));

    expect(writeText).toHaveBeenCalledWith("ABCDEF");
  });

  it("shows a short confirmation after a successful copy, then removes it", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    render(<CopyCodeButton code="ABCDEF" prominent={false} writeText={writeText} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await act(async () => {});
    expect(screen.getByRole("status").textContent).toBe("Copied to clipboard");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("tells the user to copy by hand when the clipboard fails", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    render(<CopyCodeButton code="ABCDEF" prominent={false} writeText={writeText} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await act(async () => {});

    expect(screen.getByRole("status").textContent).toBe(
      "Could not copy. Select the code and copy it by hand.",
    );
  });

  it("uses the browser clipboard by default and confirms the copy", async () => {
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
    try {
      render(<CopyCodeButton code="ABCDEF" prominent={false} />);
      fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
      await act(async () => {});

      expect(clipboard.writeText).toHaveBeenCalledWith("ABCDEF");
      expect(screen.getByRole("status").textContent).toBe("Copied to clipboard");
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("asks the user to copy by hand when no clipboard API exists", async () => {
    Reflect.deleteProperty(navigator, "clipboard");
    render(<CopyCodeButton code="ABCDEF" prominent={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await act(async () => {});

    expect(screen.getByRole("status").textContent).toBe(
      "Could not copy. Select the code and copy it by hand.",
    );
  });

  it("is drawn as the filled, prominent action while waiting for an opponent", () => {
    const { rerender } = render(<CopyCodeButton code="ABCDEF" prominent writeText={vi.fn()} />);
    const prominent = screen.getByRole("button", { name: "Copy code" }).getAttribute("style");
    rerender(<CopyCodeButton code="ABCDEF" prominent={false} writeText={vi.fn()} />);
    const quiet = screen.getByRole("button", { name: "Copy code" }).getAttribute("style");

    expect(prominent).toContain("background: rgb(24, 24, 27)");
    expect(quiet).toContain("background: rgb(255, 255, 255)");
  });
});
