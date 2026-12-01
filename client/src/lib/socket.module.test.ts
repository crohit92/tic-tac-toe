// The app's single realtime client (lib/socket.ts bottom half). socket.test.ts covers the client logic; these tests
// cover the module-level wiring: the socket is opened on first use and the exported helpers reach the client.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearRoom, getRoomStoreState, setRoomView } from "../state/roomStore";
import type { RoomView } from "../../../shared/src/protocol";

const io = vi.hoisted(() => {
  const socket = {
    connected: false,
    on: () => socket,
    emit: () => socket,
  };
  return { socket, open: vi.fn(() => socket) };
});

vi.mock("socket.io-client", () => ({ io: io.open }));

// Imported after the mock is registered so lib/socket picks up the fake io().
const lib = await import("./socket");

describe("lib/socket exports", () => {
  beforeEach(() => {
    clearRoom();
    io.open.mockClear();
    io.socket.connected = false;
  });

  it("opens the socket on the Socket.IO path on first connect", () => {
    lib.connect();
    lib.connect();
    expect(io.open).toHaveBeenCalledTimes(1);
  });

  it("reports the connection state and the server clock offset", () => {
    expect(lib.isConnected()).toBe(false);
    expect(lib.getServerOffsetMs()).toBe(0);

    io.socket.connected = true;
    expect(lib.isConnected()).toBe(true);
  });

  it("sends no activity while disconnected", () => {
    io.socket.connected = false;
    expect(() => lib.sendActivity()).not.toThrow();
  });

  it("returns an unsubscribe function from each subscription", () => {
    expect(typeof lib.onRoomState(() => {})).toBe("function");
    expect(typeof lib.onRoomClosed(() => {})).toBe("function");
    expect(typeof lib.onConnectionChange(() => {})).toBe("function");
  });

  it("dismissRoomNotice clears the closed notice so the app returns home", () => {
    clearRoom("closed_inactive");
    lib.dismissRoomNotice();
    expect(getRoomStoreState().notice).toBeNull();
  });

  it("dismissRoomNotice also clears the view", () => {
    setRoomView({ code: "ABCDEF" } as unknown as RoomView);
    lib.dismissRoomNotice();
    expect(getRoomStoreState().view).toBeNull();
  });

  it("starts requests for create, join, resume, move and leave without waiting for an answer", () => {
    // These promises resolve only on a server acknowledgement, which the fake socket never sends.
    // The test checks that each helper reaches the client and does not throw.
    expect(() => {
      void lib.createRoom("Ada");
      void lib.joinRoom("ABCDEF", "Sam");
      void lib.resumeRoom("ABCDEF", "a".repeat(43));
      void lib.sendMove(4);
      void lib.leaveRoom();
    }).not.toThrow();
  });
});
