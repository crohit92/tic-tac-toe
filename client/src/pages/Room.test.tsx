// The room screen (build spec 8.1, 8.2): what it shows for each store state, and that a cell click sends a move.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  leaveRoom: vi.fn(),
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
    socketMocks.leaveRoom.mockReset().mockResolvedValue({ ok: true });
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

  it("shows the total and each player's time, advanced by the running clock since the server sample", () => {
    vi.useFakeTimers();
    try {
      // Server sample at 1 000 000 with Radha's clock running at 5 s; the local clock is 3 s later.
      vi.setSystemTime(new Date(1_003_000));
      setRoomView(
        makeView({
          timers: {
            A: { totalMs: 5_000, running: true },
            B: { totalMs: 61_000, running: false },
            combinedMs: 66_000,
            serverNow: 1_000_000,
          },
        }),
      );
      render(<RoomPage />);

      expect(screen.getByText("Total time: 01:09")).toBeTruthy();
      expect(screen.getByRole("region", { name: "Radha panel" }).textContent).toContain(
        "Time: 00:08",
      );
      expect(screen.getByRole("region", { name: "Sam panel" }).textContent).toContain(
        "Time: 01:01",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts down the 3-second start before game 1 from nextGameAt, using the server clock offset", () => {
    vi.useFakeTimers();
    try {
      // The server clock is 500 ms ahead of the local clock, and the delay ends 3 s after the server's time.
      vi.setSystemTime(new Date(1_000_000));
      socketMocks.getServerOffsetMs.mockReturnValue(500);
      setRoomView(
        makeView({
          phase: "starting",
          turn: null,
          gameStatus: null,
          nextGameAt: 1_000_000 + 500 + 3_000,
          // Far in the future, so the inactivity warning does not add a second status region.
          inactivityDeadline: 1_000_000_000,
          timers: {
            A: { totalMs: 0, running: true },
            B: { totalMs: 0, running: false },
            combinedMs: 0,
            serverNow: 1_000_500,
          },
        }),
      );
      render(<RoomPage />);
      const status = () => screen.getByText(/^Game 1 starts in/).textContent;

      expect(status()).toContain("Game 1 starts in 3…");
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(status()).toContain("Game 1 starts in 2…");
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(status()).toContain("Game 1 starts in 1…");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the room code, both players and the board once the view arrives", () => {
    setRoomView(makeView());
    render(<RoomPage />);

    expect(screen.getByRole("heading", { name: "Room ABCDEF" })).toBeTruthy();
    expect(screen.getByText("Radha")).toBeTruthy();
    expect(screen.getByText("Sam")).toBeTruthy();
    expect(screen.getByLabelText("Board")).toBeTruthy();
  });

  it("offers a Copy code button in the header, prominent while waiting for an opponent", () => {
    setRoomView(makeView({ phase: "waiting_for_opponent", opponent: null }));
    render(<RoomPage />);

    expect(screen.getByRole("button", { name: "Copy code" })).toBeTruthy();
  });

  it("sends a move for the cell that was clicked", () => {
    setRoomView(makeView());
    render(<RoomPage />);

    fireEvent.click(screen.getByRole("button", { name: "Row 2, column 3, empty" }));

    expect(socketMocks.sendMove).toHaveBeenCalledWith(5);
  });

  it("offers Leave room in the footer while a game is in progress", () => {
    setRoomView(makeView());
    render(<RoomPage />);

    expect(screen.getByRole("button", { name: "Leave room" })).toBeTruthy();
    expect(socketMocks.leaveRoom).not.toHaveBeenCalled();
  });

  it("sends room:leave only after the player confirms, then returns home", async () => {
    const onLeft = vi.fn();
    setRoomView(makeView());
    render(<RoomPage onLeft={onLeft} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    expect(socketMocks.leaveRoom).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    await act(async () => {});

    expect(socketMocks.leaveRoom).toHaveBeenCalledTimes(1);
    expect(onLeft).toHaveBeenCalledTimes(1);
  });

  it("stays on the room and shows an error when the server refuses the leave", async () => {
    const onLeft = vi.fn();
    socketMocks.leaveRoom.mockResolvedValue({ ok: false, error: "NOT_IN_ROOM" });
    setRoomView(makeView());
    render(<RoomPage onLeft={onLeft} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave room" }));
    await act(async () => {});

    expect(onLeft).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Could not leave the room. Try again.");
  });
});
