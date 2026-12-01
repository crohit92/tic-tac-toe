// The room screen (build spec 8.1, 8.2): what it shows for each store state, and that a cell click sends a move.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearRoom, setRoomView } from "../state/roomStore";
import { makeView } from "../test/roomViewFixture";
import { RoomPage } from "./Room";

const socketMocks = vi.hoisted(() => ({
  sendMove: vi.fn(),
  sendActivity: vi.fn(),
  isConnected: vi.fn(),
  getServerOffsetMs: vi.fn(),
  onConnectionChange: vi.fn(),
}));

vi.mock("../lib/socket", () => socketMocks);

describe("Room screen", () => {
  beforeEach(() => {
    clearRoom();
    socketMocks.sendMove.mockReset().mockResolvedValue({ ok: true });
    socketMocks.sendActivity.mockReset();
    socketMocks.isConnected.mockReset().mockReturnValue(true);
    socketMocks.getServerOffsetMs.mockReset().mockReturnValue(0);
    socketMocks.onConnectionChange.mockReset().mockReturnValue(() => {});
  });

  afterEach(() => {
    cleanup();
    clearRoom();
  });

  it("says it is connecting until the first room state arrives", () => {
    render(<RoomPage />);
    expect(screen.getByRole("status").textContent).toBe("Connecting…");
  });

  it("says the room is no longer available after a room_not_found resume", () => {
    clearRoom("room_not_found");
    render(<RoomPage />);
    expect(screen.getByRole("status").textContent).toBe("This room is no longer available.");
  });

  it("shows the room code, both players and the board once the view arrives", () => {
    setRoomView(makeView());
    render(<RoomPage />);

    expect(screen.getByRole("heading", { name: "Room ABCDEF" })).toBeTruthy();
    expect(screen.getByText("Radha")).toBeTruthy();
    expect(screen.getByText("Sam")).toBeTruthy();
    expect(screen.getByLabelText("Board")).toBeTruthy();
  });

  it("sends a move for the cell that was clicked", () => {
    setRoomView(makeView());
    render(<RoomPage />);

    fireEvent.click(screen.getByRole("button", { name: "Row 2, column 3, empty" }));

    expect(socketMocks.sendMove).toHaveBeenCalledWith(5);
  });
});
