// Routing (build spec 8.1, 8.4, AC-11): Home, the room screen and the closed screen, and resuming a stored seat.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { saveSession } from "./lib/session";
import { clearRoom, setRoomView } from "./state/roomStore";
import { installMemoryStorage } from "./test/memoryStorage";
import { makeView } from "./test/roomViewFixture";

const socketMocks = vi.hoisted(() => ({
  resumeRoom: vi.fn(),
}));

// Only resumeRoom is replaced (it needs a server acknowledgement). dismissRoomNotice keeps its real behaviour,
// which clears the closed notice in the store.
vi.mock("./lib/socket", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/socket")>()),
  resumeRoom: socketMocks.resumeRoom,
}));

const HOME_HEADING = "Tic-Tac-Toe Online";
const TOKEN = "a".repeat(43);

describe("App routing", () => {
  beforeEach(() => {
    installMemoryStorage();
    clearRoom();
    socketMocks.resumeRoom.mockReset();
  });

  afterEach(() => {
    cleanup();
    clearRoom();
  });

  it("shows Home when no session is stored", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: HOME_HEADING })).toBeTruthy();
    expect(socketMocks.resumeRoom).not.toHaveBeenCalled();
  });

  it("resumes a stored seat on load and shows the room", async () => {
    saveSession("ABCDEF", { sessionToken: TOKEN, seat: "A", name: "Radha" });
    socketMocks.resumeRoom.mockResolvedValue({ ok: true });
    setRoomView(makeView());

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Room ABCDEF" })).toBeTruthy();
    expect(socketMocks.resumeRoom).toHaveBeenCalledWith("ABCDEF", TOKEN);
  });

  it("returns to Home when the stored seat is no longer valid", async () => {
    saveSession("ABCDEF", { sessionToken: TOKEN, seat: "A", name: "Radha" });
    socketMocks.resumeRoom.mockResolvedValue({ ok: false, error: "SESSION_INVALID" });

    render(<App />);

    expect(await screen.findByRole("heading", { name: HOME_HEADING })).toBeTruthy();
  });

  it("keeps the room screen when the room is gone, so it can say so", async () => {
    saveSession("ABCDEF", { sessionToken: TOKEN, seat: "A", name: "Radha" });
    socketMocks.resumeRoom.mockImplementation(() => {
      setRoomView(makeView());
      clearRoom("room_not_found");
      return Promise.resolve({ ok: false, error: "ROOM_NOT_FOUND" });
    });

    render(<App />);

    expect(await screen.findByText("This room is no longer available.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: HOME_HEADING })).toBeNull();
  });

  it("shows the closed screen after an inactive close, and Return to home dismisses it", () => {
    clearRoom("closed_inactive");
    render(<App />);

    expect(screen.getByRole("heading", { name: "Room closed" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Return to home" }));

    expect(screen.getByRole("heading", { name: HOME_HEADING })).toBeTruthy();
  });
});
