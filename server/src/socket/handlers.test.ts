// Unit tests for the socket gateway (ENG-10; build spec 6.1 to 6.4; ADR 0005). The Socket.IO server,
// its sockets and the room service are fakes, so each test checks one routing decision: which
// service call is made, what is acknowledged, and which sockets join or leave a room. The wire
// behaviour is covered by server/test/integration/gateway.test.ts.
import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { Server } from "socket.io";
import { CLIENT_EVENT, SERVER_EVENT, type RoomView } from "../../../shared/src/protocol";
import type { RoomEvents, RoomService } from "../room/roomService";
import { createRoomEvents, registerHandlers } from "./handlers";

type Handler = (...args: unknown[]) => void;

// A socket as the gateway uses it: handlers by event, emitted packets, and room membership.
interface FakeSocket {
  id: string;
  data: Record<string, unknown>;
  joined: Set<string>;
  packets: [string, unknown][];
  handlers: Map<string, Handler>;
  on(event: string, handler: Handler): void;
  emit(event: string, payload: unknown): void;
  join(room: string): Promise<void>;
  leave(room: string): Promise<void>;
  receive(event: string, ...args: unknown[]): void;
}

function fakeSocket(id: string): FakeSocket {
  const socket: FakeSocket = {
    id,
    data: {},
    joined: new Set(),
    packets: [],
    handlers: new Map(),
    on(event, handler) {
      socket.handlers.set(event, handler);
    },
    emit(event, payload) {
      socket.packets.push([event, payload]);
    },
    join(room) {
      socket.joined.add(room);
      return Promise.resolve();
    },
    leave(room) {
      socket.joined.delete(room);
      return Promise.resolve();
    },
    receive(event, ...args) {
      const handler = socket.handlers.get(event);
      if (handler === undefined) throw new Error(`no handler for ${event}`);
      handler(...args);
    },
  };
  return socket;
}

interface FakeServer {
  io: Server;
  sockets: Map<string, FakeSocket>;
  // Opens a connection: returns the socket after the gateway has registered its handlers.
  connect(id: string): FakeSocket;
}

function fakeServer(): FakeServer {
  const sockets = new Map<string, FakeSocket>();
  let onConnection: ((socket: FakeSocket) => void) | undefined;

  // The adapter's view of rooms is derived from the sockets' membership, as Socket.IO does.
  function roomsMap(): Map<string, Set<string>> {
    const rooms = new Map<string, Set<string>>();
    for (const socket of sockets.values()) {
      for (const room of socket.joined) {
        const members = rooms.get(room) ?? new Set<string>();
        members.add(socket.id);
        rooms.set(room, members);
      }
    }
    return rooms;
  }

  // Only the parts of the Socket.IO server the gateway uses are faked.
  const io = {
    on(event: string, handler: (socket: FakeSocket) => void) {
      if (event === "connection") onConnection = handler;
    },
    to(room: string) {
      return {
        emit(event: string, payload: unknown) {
          for (const socket of sockets.values()) {
            if (socket.joined.has(room)) socket.emit(event, payload);
          }
        },
      };
    },
    sockets: {
      sockets,
      get adapter() {
        return { rooms: roomsMap() };
      },
    },
  };

  return {
    io: io as unknown as Server,
    sockets,
    connect(id) {
      const socket = fakeSocket(id);
      sockets.set(id, socket);
      if (onConnection === undefined) throw new Error("gateway not registered");
      onConnection(socket);
      return socket;
    },
  };
}

// Each service method as a mock. Only the methods the gateway calls are faked.
type FakeService = Record<keyof RoomService, ReturnType<typeof mock>>;

interface Harness {
  server: FakeServer;
  service: FakeService;
  limiter: { allow: ReturnType<typeof mock>; forget: ReturnType<typeof mock> };
}

// Registers the gateway on a fake server. Each service method is a mock that returns `undefined`
// unless a test sets a return value.
function harness(): Harness {
  const server = fakeServer();
  const service = {
    createRoom: mock(() => ({ ok: true, code: "ABCDEF", seat: "A", sessionToken: "t" })),
    joinRoom: mock(() => ({ ok: true, code: "ABCDEF", seat: "B", sessionToken: "u" })),
    resumeRoom: mock(() => ({ ok: true, code: "ABCDEF", seat: "A" })),
    applyMove: mock(() => ({ ok: true })),
    leaveRoom: mock(() => ({ ok: true })),
    recordActivity: mock(() => undefined),
    handleDisconnect: mock(() => undefined),
    viewFor: mock((_code: string, seat: string) => viewFor(seat)),
    runDueTasks: mock(() => undefined),
    removeInactiveRooms: mock(() => undefined),
  };
  const limiter = { allow: mock(() => true), forget: mock(() => undefined) };
  registerHandlers(server.io, {
    service: service as unknown as RoomService,
    limiter: limiter,
    events: createRoomEvents(server.io, () => service as unknown as RoomService),
  });
  return { server, service, limiter };
}

// A minimal view. The gateway only passes it through, so only the identity matters here.
function viewFor(seat: string): RoomView {
  return { code: "ABCDEF", you: { seat } } as unknown as RoomView;
}

// Runs a command with an ack callback and returns the reply the gateway sent.
function ackedBy(socket: FakeSocket, event: string, payload: unknown): { replies: unknown[] } {
  const replies: unknown[] = [];
  socket.receive(event, payload, (reply: unknown) => replies.push(reply));
  return { replies };
}

const INVALID = { ok: false, error: "INVALID_PAYLOAD" };
const RATE_LIMITED = { ok: false, error: "RATE_LIMITED" };

describe("room:create", () => {
  test("creates the room, attaches the socket to it and sends its own view", () => {
    const { server, service } = harness();
    const socket = server.connect("s1");

    const { replies } = ackedBy(socket, CLIENT_EVENT.ROOM_CREATE, { name: "Ada" });

    expect(service.createRoom).toHaveBeenCalledWith({ name: "Ada", socketId: "s1" });
    expect(replies).toEqual([{ ok: true, code: "ABCDEF", seat: "A", sessionToken: "t" }]);
    expect(socket.joined.has("ABCDEF")).toBe(true);
    expect(socket.data).toEqual({ code: "ABCDEF", seat: "A" });
    expect(socket.packets).toEqual([[SERVER_EVENT.ROOM_STATE, viewFor("A")]]);
  });

  test("a socket that is already in another room leaves it when it creates a new one", () => {
    const { server } = harness();
    const socket = server.connect("s1");
    socket.joined.add("OLDOLD");
    socket.data = { code: "OLDOLD", seat: "B" };

    ackedBy(socket, CLIENT_EVENT.ROOM_CREATE, { name: "Ada" });

    expect(socket.joined.has("OLDOLD")).toBe(false);
    expect(socket.data).toEqual({ code: "ABCDEF", seat: "A" });
  });

  test("a payload that fails validation is refused before the service is called", () => {
    const { server, service } = harness();
    const socket = server.connect("s1");

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_CREATE, { name: "" }).replies).toEqual([INVALID]);
    expect(service.createRoom).not.toHaveBeenCalled();
    expect(socket.joined.size).toBe(0);
  });

  test("a refused create does not attach the socket or send a view", () => {
    const { server, service } = harness();
    service.createRoom.mockImplementation(() => ({ ok: false, error: "INVALID_NAME" }));
    const socket = server.connect("s1");

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_CREATE, { name: "Ada" }).replies).toEqual([
      { ok: false, error: "INVALID_NAME" },
    ]);
    expect(socket.joined.size).toBe(0);
    expect(socket.packets).toEqual([]);
  });
});

describe("room:join and room:resume", () => {
  test("a join attaches the socket to the room it joined", () => {
    const { server, service, limiter } = harness();
    const socket = server.connect("s2");

    const { replies } = ackedBy(socket, CLIENT_EVENT.ROOM_JOIN, { code: "ABCDEF", name: "Grace" });

    expect(limiter.allow).toHaveBeenCalledWith("s2", "join");
    expect(service.joinRoom).toHaveBeenCalledWith({
      code: "ABCDEF",
      name: "Grace",
      socketId: "s2",
    });
    expect(replies).toEqual([{ ok: true, code: "ABCDEF", seat: "B", sessionToken: "u" }]);
    expect(socket.data).toEqual({ code: "ABCDEF", seat: "B" });
    expect(socket.packets).toEqual([[SERVER_EVENT.ROOM_STATE, viewFor("B")]]);
  });

  test("a join over the rate limit is refused and the service is not called", () => {
    const { server, service, limiter } = harness();
    limiter.allow.mockImplementation(() => false);
    const socket = server.connect("s2");

    expect(
      ackedBy(socket, CLIENT_EVENT.ROOM_JOIN, { code: "ABCDEF", name: "Grace" }).replies,
    ).toEqual([RATE_LIMITED]);
    expect(service.joinRoom).not.toHaveBeenCalled();
  });

  test("a join with a bad payload is refused without using the rate limit budget", () => {
    const { server, service, limiter } = harness();
    const socket = server.connect("s2");

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_JOIN, { code: "bad", name: "Grace" }).replies).toEqual(
      [INVALID],
    );
    expect(limiter.allow).not.toHaveBeenCalled();
    expect(service.joinRoom).not.toHaveBeenCalled();
  });

  test("a resume shares the join budget and attaches the socket on success", () => {
    const { server, service, limiter } = harness();
    const socket = server.connect("s3");
    const token = "a".repeat(43);

    const { replies } = ackedBy(socket, CLIENT_EVENT.ROOM_RESUME, {
      code: "ABCDEF",
      sessionToken: token,
    });

    expect(limiter.allow).toHaveBeenCalledWith("s3", "join");
    expect(service.resumeRoom).toHaveBeenCalledWith({
      code: "ABCDEF",
      sessionToken: token,
      socketId: "s3",
    });
    expect(replies).toEqual([{ ok: true, code: "ABCDEF", seat: "A" }]);
    expect(socket.data).toEqual({ code: "ABCDEF", seat: "A" });
  });

  test("a resume the service refuses leaves the socket outside the room", () => {
    const { server, service } = harness();
    service.resumeRoom.mockImplementation(() => ({ ok: false, error: "SESSION_INVALID" }));
    const socket = server.connect("s3");

    expect(
      ackedBy(socket, CLIENT_EVENT.ROOM_RESUME, { code: "ABCDEF", sessionToken: "a".repeat(43) })
        .replies,
    ).toEqual([{ ok: false, error: "SESSION_INVALID" }]);
    expect(socket.joined.size).toBe(0);
    expect(socket.packets).toEqual([]);
  });
});

describe("game:move", () => {
  test("a valid move goes to the service with the socket id and its result is acknowledged", () => {
    const { server, service, limiter } = harness();
    const socket = server.connect("s4");

    const { replies } = ackedBy(socket, CLIENT_EVENT.GAME_MOVE, { index: 4 });

    expect(limiter.allow).toHaveBeenCalledWith("s4", "move");
    expect(service.applyMove).toHaveBeenCalledWith({ socketId: "s4", index: 4 });
    expect(replies).toEqual([{ ok: true }]);
  });

  test("a move with a bad index is refused before the rate limit or the service", () => {
    const { server, service, limiter } = harness();
    const socket = server.connect("s4");

    expect(ackedBy(socket, CLIENT_EVENT.GAME_MOVE, { index: 9 }).replies).toEqual([INVALID]);
    expect(limiter.allow).not.toHaveBeenCalled();
    expect(service.applyMove).not.toHaveBeenCalled();
  });

  test("a move over the rate limit is refused and the service is not called", () => {
    const { server, service, limiter } = harness();
    limiter.allow.mockImplementation(() => false);
    const socket = server.connect("s4");

    expect(ackedBy(socket, CLIENT_EVENT.GAME_MOVE, { index: 4 }).replies).toEqual([RATE_LIMITED]);
    expect(service.applyMove).not.toHaveBeenCalled();
  });

  test("a move the service rejects returns its error code", () => {
    const { server, service } = harness();
    service.applyMove.mockImplementation(() => ({ ok: false, error: "NOT_YOUR_TURN" }));
    const socket = server.connect("s4");

    expect(ackedBy(socket, CLIENT_EVENT.GAME_MOVE, { index: 4 }).replies).toEqual([
      { ok: false, error: "NOT_YOUR_TURN" },
    ]);
  });
});

describe("room:leave", () => {
  test("a successful leave detaches the socket from the room", () => {
    const { server, service } = harness();
    const socket = server.connect("s5");
    ackedBy(socket, CLIENT_EVENT.ROOM_CREATE, { name: "Ada" });

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_LEAVE, {}).replies).toEqual([{ ok: true }]);
    expect(service.leaveRoom).toHaveBeenCalledWith({ socketId: "s5" });
    expect(socket.joined.size).toBe(0);
    expect(socket.data).toEqual({ code: undefined, seat: undefined });
  });

  test("a refused leave keeps the socket in the room", () => {
    const { server, service } = harness();
    const socket = server.connect("s5");
    ackedBy(socket, CLIENT_EVENT.ROOM_CREATE, { name: "Ada" });
    service.leaveRoom.mockImplementation(() => ({ ok: false, error: "NOT_IN_ROOM" }));

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_LEAVE, {}).replies).toEqual([
      { ok: false, error: "NOT_IN_ROOM" },
    ]);
    expect(socket.joined.has("ABCDEF")).toBe(true);
  });

  test("a leave with an unexpected payload is refused without calling the service", () => {
    const { server, service } = harness();
    const socket = server.connect("s5");

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_LEAVE, { surprise: 1 }).replies).toEqual([INVALID]);
    expect(service.leaveRoom).not.toHaveBeenCalled();
  });
});

describe("room:activity", () => {
  test("a valid activity call is passed to the service and sends no reply", () => {
    const { server, service } = harness();
    const socket = server.connect("s6");

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_ACTIVITY, {}).replies).toEqual([]);
    expect(service.recordActivity).toHaveBeenCalledWith({ socketId: "s6" });
  });

  test("an activity call with a payload is dropped silently", () => {
    const { server, service, limiter } = harness();
    const socket = server.connect("s6");

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_ACTIVITY, { extra: 1 }).replies).toEqual([]);
    expect(limiter.allow).not.toHaveBeenCalled();
    expect(service.recordActivity).not.toHaveBeenCalled();
  });

  test("an activity call inside the interval is dropped silently", () => {
    const { server, service, limiter } = harness();
    limiter.allow.mockImplementation(() => false);
    const socket = server.connect("s6");

    expect(ackedBy(socket, CLIENT_EVENT.ROOM_ACTIVITY, {}).replies).toEqual([]);
    expect(service.recordActivity).not.toHaveBeenCalled();
  });
});

describe("disconnect", () => {
  test("a disconnect clears the socket's limits and tells the service", () => {
    const { server, service, limiter } = harness();
    const socket = server.connect("s7");

    socket.receive("disconnect");

    expect(limiter.forget).toHaveBeenCalledWith("s7");
    expect(service.handleDisconnect).toHaveBeenCalledWith({ socketId: "s7" });
  });
});

describe("room events (build spec 6.3)", () => {
  // Two sockets in room ABCDEF: `a` holds seat A and `b` holds seat B.
  function twoSeated() {
    const { server, service } = harness();
    const a = server.connect("a");
    const b = server.connect("b");
    a.joined.add("ABCDEF");
    a.data = { code: "ABCDEF", seat: "A" };
    b.joined.add("ABCDEF");
    b.data = { code: "ABCDEF", seat: "B" };
    return { server, service, a, b };
  }

  function eventsFor(server: FakeServer, service: FakeService): RoomEvents {
    return createRoomEvents(server.io, () => service);
  }

  test("roomChanged sends each seated socket its own view", () => {
    const { server, service, a, b } = twoSeated();

    eventsFor(server, service).roomChanged("ABCDEF");

    expect(a.packets).toEqual([[SERVER_EVENT.ROOM_STATE, viewFor("A")]]);
    expect(b.packets).toEqual([[SERVER_EVENT.ROOM_STATE, viewFor("B")]]);
  });

  test("roomChanged detaches a socket whose seat is gone, and skips sockets with no seat", () => {
    const { server, service, a, b } = twoSeated();
    service.viewFor.mockImplementation((_code: string, seat: string) =>
      seat === "B" ? undefined : viewFor(seat),
    );
    const spectator = server.connect("spectator");
    spectator.joined.add("ABCDEF");

    eventsFor(server, service).roomChanged("ABCDEF");

    expect(b.joined.has("ABCDEF")).toBe(false);
    expect(b.data).toEqual({ code: undefined, seat: undefined });
    expect(b.packets).toEqual([]);
    expect(a.packets).toEqual([[SERVER_EVENT.ROOM_STATE, viewFor("A")]]);
    expect(spectator.packets).toEqual([]);
  });

  test("opponent_left, opponent_disconnected and opponent_reconnected name the player", () => {
    const { server, service, a, b } = twoSeated();
    const room = eventsFor(server, service);

    room.opponentLeft("ABCDEF", "Ada");
    room.opponentDisconnected("ABCDEF", "Ada");
    room.opponentReconnected("ABCDEF", "Ada");

    const expected: [string, unknown][] = [
      [SERVER_EVENT.ROOM_OPPONENT_LEFT, { name: "Ada" }],
      [SERVER_EVENT.ROOM_OPPONENT_DISCONNECTED, { name: "Ada" }],
      [SERVER_EVENT.ROOM_OPPONENT_RECONNECTED, { name: "Ada" }],
    ];
    expect(a.packets).toEqual(expected);
    expect(b.packets).toEqual(expected);
  });

  test("roomClosed tells everyone in the room and detaches them", () => {
    const { server, service, a, b } = twoSeated();

    eventsFor(server, service).roomClosed("ABCDEF", "inactive");

    expect(a.packets).toEqual([[SERVER_EVENT.ROOM_CLOSED, { reason: "inactive" }]]);
    expect(b.packets).toEqual([[SERVER_EVENT.ROOM_CLOSED, { reason: "inactive" }]]);
    expect(a.joined.size).toBe(0);
    expect(b.joined.size).toBe(0);
  });
});

describe("acknowledgements", () => {
  test("a command sent without an ack callback is still handled and does not throw", () => {
    const { server, service } = harness();
    const socket = server.connect("s8");

    expect(() => socket.receive(CLIENT_EVENT.GAME_MOVE, { index: 4 })).not.toThrow();
    expect(service.applyMove).toHaveBeenCalledWith({ socketId: "s8", index: 4 });
  });
});

describe("unexpected failures (build spec 9)", () => {
  // The secret words are in the message the service throws. They must never reach the log.
  const SECRET_NAME = "Ada Lovelace SECRET-NAME";
  const SECRET_TOKEN = "TOKEN-SECRET-9f1e7c";

  // Every console.error line written during a test, one entry per call.
  let logged: string[] = [];

  beforeEach(() => {
    logged = [];
    spyOn(console, "error").mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
  });

  afterEach(() => {
    mock.restore();
  });

  test("a service failure is acknowledged with INTERNAL_ERROR and the socket is not attached", () => {
    const { server, service } = harness();
    service.createRoom.mockImplementation(() => {
      throw new Error(`${SECRET_NAME} ${SECRET_TOKEN}`);
    });
    const socket = server.connect("s1");

    const { replies } = ackedBy(socket, CLIENT_EVENT.ROOM_CREATE, { name: "Ada" });

    expect(replies).toEqual([{ ok: false, error: "INTERNAL_ERROR" }]);
    expect(socket.joined.size).toBe(0);
  });

  test("the log names the event and the error class only, never the message", () => {
    const { server, service } = harness();
    service.applyMove.mockImplementation(() => {
      throw new Error(`${SECRET_NAME} ${SECRET_TOKEN}`);
    });
    const socket = server.connect("s1");

    ackedBy(socket, CLIENT_EVENT.GAME_MOVE, { index: 0 });

    expect(logged).toEqual([
      `Unexpected failure while handling ${CLIENT_EVENT.GAME_MOVE} (Error).`,
    ]);
    expect(logged.join("\n")).not.toContain(SECRET_NAME);
    expect(logged.join("\n")).not.toContain(SECRET_TOKEN);
  });

  test("a throwing room:activity or disconnect does not escape the socket handler", () => {
    const { server, service } = harness();
    service.recordActivity.mockImplementation(() => {
      throw new Error(SECRET_TOKEN);
    });
    service.handleDisconnect.mockImplementation(() => {
      throw new Error(SECRET_TOKEN);
    });
    const socket = server.connect("s1");

    expect(() => socket.receive(CLIENT_EVENT.ROOM_ACTIVITY, {})).not.toThrow();
    expect(() => socket.receive("disconnect")).not.toThrow();
    expect(logged).toHaveLength(2);
  });
});
