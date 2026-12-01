// Behaviour of the Home screen's create and join actions (build spec 8.1, FR-01 to FR-07).
// The socket helpers are replaced, so these tests only check what the page asks for and how it reacts.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMemoryStorage } from "../test/memoryStorage";
import { Home } from "./Home";

const socketMocks = vi.hoisted(() => ({
  createRoom: vi.fn(),
  joinRoom: vi.fn(),
}));

vi.mock("../lib/socket", () => ({
  createRoom: socketMocks.createRoom,
  joinRoom: socketMocks.joinRoom,
}));

function nameInput(): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>("Your name");
}

function codeInput(): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>("Room code");
}

describe("Home screen actions", () => {
  beforeEach(() => {
    installMemoryStorage();
    socketMocks.createRoom.mockReset();
    socketMocks.joinRoom.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("creates a room with the trimmed name and enters it at once", async () => {
    socketMocks.createRoom.mockResolvedValue({ ok: true, code: "ABCDEF" });
    const onEnterRoom = vi.fn();
    render(<Home onEnterRoom={onEnterRoom} />);

    fireEvent.change(nameInput(), { target: { value: "  Ada  " } });
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    await waitFor(() => expect(onEnterRoom).toHaveBeenCalledWith("ABCDEF"));
    expect(socketMocks.createRoom).toHaveBeenCalledWith("Ada");
  });

  it("does not call the server when the name is missing, and shows why", async () => {
    const onEnterRoom = vi.fn();
    render(<Home onEnterRoom={onEnterRoom} />);

    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect((await screen.findByRole("alert")).textContent).not.toBe("");
    expect(socketMocks.createRoom).not.toHaveBeenCalled();
    expect(onEnterRoom).not.toHaveBeenCalled();
  });

  it("shows the server's error and stays on the home screen when a create fails", async () => {
    socketMocks.createRoom.mockResolvedValue({ ok: false, error: "RATE_LIMITED" });
    const onEnterRoom = vi.fn();
    render(<Home onEnterRoom={onEnterRoom} />);

    fireEvent.change(nameInput(), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect((await screen.findByRole("alert")).textContent).not.toBe("");
    expect(onEnterRoom).not.toHaveBeenCalled();
  });

  it("shows a server unavailable message when the request rejects", async () => {
    socketMocks.createRoom.mockRejectedValue(new Error("socket closed"));
    render(<Home onEnterRoom={() => {}} />);

    fireEvent.change(nameInput(), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("joins a room with the code typed in uppercase", async () => {
    socketMocks.joinRoom.mockResolvedValue({ ok: true, code: "ABC234" });
    const onEnterRoom = vi.fn();
    render(<Home onEnterRoom={onEnterRoom} />);

    fireEvent.change(nameInput(), { target: { value: "Sam" } });
    fireEvent.change(codeInput(), { target: { value: "  abc234  " } });
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));

    await waitFor(() => expect(onEnterRoom).toHaveBeenCalledWith("ABC234"));
    expect(socketMocks.joinRoom).toHaveBeenCalledWith("ABC234", "Sam");
  });

  it("joins when Enter is pressed in the code field, without creating a room", async () => {
    socketMocks.joinRoom.mockResolvedValue({ ok: true, code: "ABC234" });
    const onEnterRoom = vi.fn();
    render(<Home onEnterRoom={onEnterRoom} />);

    fireEvent.change(nameInput(), { target: { value: "Sam" } });
    fireEvent.change(codeInput(), { target: { value: "ABC234" } });
    fireEvent.keyDown(codeInput(), { key: "Enter" });

    await waitFor(() => expect(onEnterRoom).toHaveBeenCalledWith("ABC234"));
    expect(socketMocks.createRoom).not.toHaveBeenCalled();
  });

  it("reports a code of the wrong length without calling the server", async () => {
    render(<Home onEnterRoom={() => {}} />);

    fireEvent.change(nameInput(), { target: { value: "Sam" } });
    fireEvent.change(codeInput(), { target: { value: "AB" } });
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));

    expect((await screen.findByRole("alert")).textContent).not.toBe("");
    expect(socketMocks.joinRoom).not.toHaveBeenCalled();
  });

  it("shows the server's error when the room cannot be joined", async () => {
    socketMocks.joinRoom.mockResolvedValue({ ok: false, error: "ROOM_NOT_FOUND" });
    const onEnterRoom = vi.fn();
    render(<Home onEnterRoom={onEnterRoom} />);

    fireEvent.change(nameInput(), { target: { value: "Sam" } });
    fireEvent.change(codeInput(), { target: { value: "ZZZZZZ" } });
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));

    expect((await screen.findByRole("alert")).textContent).not.toBe("");
    expect(onEnterRoom).not.toHaveBeenCalled();
  });
});
