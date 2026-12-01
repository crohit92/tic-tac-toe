// The Leave room control and its inline confirmation (FR-46, build spec 8.2).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LeaveRoomFooter } from "./LeaveRoomFooter";

afterEach(() => {
  cleanup();
});

describe("LeaveRoomFooter (FR-46, build spec 8.2)", () => {
  it("shows a Leave room button and does not leave on the first click", () => {
    const onConfirm = vi.fn().mockResolvedValue(true);
    render(<LeaveRoomFooter onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Leave this room?" })).toBeTruthy();
    expect(screen.getByText("The current game will end.")).toBeTruthy();
  });

  it("focuses Stay in room when the confirmation opens", () => {
    render(<LeaveRoomFooter onConfirm={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Stay in room" }));
  });

  it("closes the confirmation without leaving when the player stays", () => {
    const onConfirm = vi.fn().mockResolvedValue(true);
    render(<LeaveRoomFooter onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    fireEvent.click(screen.getByRole("button", { name: "Stay in room" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Leave room" })).toBeTruthy();
  });

  it("closes the confirmation when Escape is pressed", () => {
    const onConfirm = vi.fn().mockResolvedValue(true);
    render(<LeaveRoomFooter onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("sends the leave only after the confirmation is accepted", async () => {
    const onConfirm = vi.fn().mockResolvedValue(true);
    render(<LeaveRoomFooter onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => {});
  });

  it("shows an error and returns to the Leave room button when the server refuses", async () => {
    const onConfirm = vi.fn().mockResolvedValue(false);
    render(<LeaveRoomFooter onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    await act(async () => {});

    expect(screen.getByRole("alert").textContent).toBe("Could not leave the room. Try again.");
    expect(screen.getByRole("button", { name: "Leave room" })).toBeTruthy();
  });

  it("shows the same error when the leave request fails", async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error("offline"));
    render(<LeaveRoomFooter onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    await act(async () => {});

    expect(screen.getByRole("alert").textContent).toBe("Could not leave the room. Try again.");
  });
});
