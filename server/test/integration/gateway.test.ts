// Gateway integration tests (ENG-12, build spec 6.1 to 6.4; ADR 0005; module architecture 4.6).
// A real Bun server runs the Socket.IO gateway, the room service and the rate limiter. Real
// socket.io-client connections drive every command. The clock and the random source are injected,
// so the tests are deterministic (ENG-13). Each test starts its own server (ENG-15).
//
// No test waits for real time (work item 104). Ordering comes from the protocol instead:
// - Socket.IO delivers one socket's packets in order. After a command's ack arrives, every event
//   the server sent before that ack has been received, so `flush` (an invalid command, answered
//   at once) is a deterministic barrier.
// - Events that have no ack (a disconnect) are awaited with `waitFor`, which re-checks on every
//   event the client receives. Its only timer is a failure guard that fires when a test is broken.
import { afterEach, describe, expect, test } from "bun:test";
import { io as connectClient, type Socket } from "socket.io-client";
import type { RoomView } from "../../../shared/src/protocol";
import { createRealtime } from "../../src/realtime";
import { createRoomEvents, registerHandlers } from "../../src/socket/handlers";
import { createRateLimiter } from "../../src/socket/rateLimit";
import { createRoomService, type RoomService } from "../../src/room/roomService";
import { createRoomStore, type RoomStore } from "../../src/room/roomStore";

interface Gateway {
  url: string;
  service: RoomService;
  store: RoomStore;
  // Every service method the gateway called, in order (viewFor is recorded too).
  calls: string[];
  setNow(time: number): void;
  stop(): Promise<void>;
}

interface Logged {
  event: string;
  payload: unknown;
}

// What a client received: each event in order, with its payload.
interface Watched {
  socket: Socket;
  log: Logged[];
  // Re-checks a pending waitFor each time the client receives an event.
  waiters: (() => void)[];
}

interface Ack {
  ok: boolean;
  error?: string;
  code?: string;
  seat?: string;
  sessionToken?: string;
}

const INACTIVITY_MS = 1_800_000;
const START = 1_000_000;
const FAILURE_GUARD_MS = 2_000;

const servers: Gateway[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  for (const gateway of servers.splice(0)) await gateway.stop();
});

// Starts a gateway. `joinLimit` sets the room:join budget (6.2 uses 10 per minute).
function startGateway(joinLimit = 10): Gateway {
  let now = START;
  let draws = 0;
  let tokens = 0;
  const calls: string[] = [];

  const realtime = createRealtime({ clientOrigin: "http://localhost:5173" });
  const events = createRoomEvents(realtime.io, () => service);
  const store = createRoomStore();
  // Timers are never run here: the tests drive every step themselves.
  const service: RoomService = createRoomService({
    store,
    now: () => now,
    randomInt: (max) => {
      draws += 1;
      return (draws * 7) % max;
    },
    randomToken: () => {
      tokens += 1;
      return String(tokens).padStart(43, "t");
    },
    schedule: () => undefined,
    events,
    config: { roomInactivityMs: INACTIVITY_MS, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
  });

  // The gateway gets a recording proxy, so tests can see which service methods it called.
  const recorded = new Proxy(service, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push(String(prop));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });

  registerHandlers(realtime.io, {
    service: recorded,
    limiter: createRateLimiter({ now: () => now, joinLimit }),
    events,
  });

  // Port 0 asks the OS for a free port, so tests never share one.
  const server = Bun.serve({
    port: 0,
    idleTimeout: 30,
    fetch: (request, server) => realtime.fetch(request, server),
    websocket: { ...realtime.websocket },
  });

  const gateway: Gateway = {
    url: `http://localhost:${server.port}`,
    service,
    store,
    calls,
    setNow: (time) => {
      now = time;
    },
    stop: () => server.stop(true),
  };
  servers.push(gateway);
  return gateway;
}

async function connect(gateway: Gateway): Promise<Watched> {
  const socket = connectClient(gateway.url, {
    transports: ["websocket"],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(socket);
  const watched: Watched = { socket, log: [], waiters: [] };
  socket.onAny((event: string, payload: unknown) => {
    watched.log.push({ event, payload });
    for (const waiter of watched.waiters.splice(0)) waiter();
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  return watched;
}

// Sends one command and returns its acknowledgement.
async function command(watched: Watched, event: string, payload: unknown): Promise<Ack> {
  return (await watched.socket.timeout(FAILURE_GUARD_MS).emitWithAck(event, payload)) as Ack;
}

// Sends one command with a raw callback and returns every reply the server sent to it.
async function repliesTo(watched: Watched, event: string, payload: unknown): Promise<unknown[]> {
  const replies: unknown[] = [];
  watched.socket.emit(event, payload, (reply: unknown) => replies.push(reply));
  await flush(watched);
  return replies;
}

// Waits until the server has handled everything sent so far on this socket. An invalid game:move
// is answered at once and calls no service method, so it is a pure round trip.
async function flush(watched: Watched): Promise<void> {
  await command(watched, "game:move", {});
}

// Resolves when check() is true. It is re-run after each event the client receives, so the
// wait ends as soon as the state changes, not after a fixed delay.
function waitFor(watched: Watched, check: () => boolean, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const guard = setTimeout(
      () => reject(new Error(`timed out waiting for ${label}`)),
      FAILURE_GUARD_MS,
    );
    const attempt = (): void => {
      if (!check()) {
        watched.waiters.push(attempt);
        return;
      }
      clearTimeout(guard);
      resolve();
    };
    attempt();
  });
}

function eventsNamed(watched: Watched, event: string): unknown[] {
  return watched.log.filter((entry) => entry.event === event).map((entry) => entry.payload);
}

function latestView(watched: Watched): RoomView | undefined {
  return eventsNamed(watched, "room:state").at(-1) as RoomView | undefined;
}

// Two players in one room: A creates it, B joins with the code. Both have received the state
// that the two joins produced.
async function twoPlayers(gateway: Gateway) {
  const a = await connect(gateway);
  const created = await command(a, "room:create", { name: "Ada" });
  if (!created.ok || !created.code || !created.sessionToken) throw new Error("create failed");

  const b = await connect(gateway);
  const joined = await command(b, "room:join", { code: created.code, name: "Grace" });
  if (!joined.ok || !joined.sessionToken) throw new Error("join failed");

  await flush(a);
  await flush(b);
  return {
    a,
    b,
    code: created.code,
    tokenA: created.sessionToken,
    tokenB: joined.sessionToken,
  };
}

// Two players in a game in progress. Game 1 is not started by the service yet (see the todo in
// the game:move block), so the stored room is put into `playing` directly. The store returns
// copies, so the change is saved back. The mover is the seat whose mark is the turn.
async function playingGame(gateway: Gateway) {
  const players = await twoPlayers(gateway);
  const room = gateway.store.getRoom(players.code);
  if (room === undefined) throw new Error("room missing");
  room.phase = "playing";
  gateway.store.saveRoom(room);

  const viewA = gateway.service.viewFor(players.code, "A") as RoomView;
  const moverIsA = viewA.you.mark === viewA.turn;
  return {
    ...players,
    mover: moverIsA ? players.a : players.b,
    other: moverIsA ? players.b : players.a,
    moverMark: viewA.turn,
  };
}

describe("payload validation (6.1)", () => {
  test("invalid payloads return INVALID_PAYLOAD and call no service method", async () => {
    const gateway = startGateway();
    const client = await connect(gateway);

    const invalid: [string, unknown][] = [
      ["room:create", { name: "" }],
      ["room:create", { name: "   " }],
      ["room:create", { name: "Ada", extra: true }],
      ["room:join", { code: "bad", name: "Grace" }],
      ["room:resume", { code: "ABCDEF", sessionToken: "too-short" }],
      ["game:move", { index: 9 }],
      ["game:move", { index: "0" }],
      ["room:leave", { surprise: 1 }],
    ];
    for (const [event, payload] of invalid) {
      expect(await command(client, event, payload)).toEqual({
        ok: false,
        error: "INVALID_PAYLOAD",
      });
    }

    // An invalid activity call is dropped without a reply and without touching the service.
    expect(await repliesTo(client, "room:activity", { extra: 1 })).toEqual([]);
    expect(gateway.calls).toEqual([]);
  });
});

describe("one acknowledgement per command (6.2)", () => {
  test("every command, success or error, is answered exactly once", async () => {
    const gateway = startGateway();
    const cases: [string, unknown][] = [
      ["room:create", { name: "Ada" }],
      ["room:join", { code: "ABCDEF", name: "Grace" }],
      ["room:resume", { code: "ABCDEF", sessionToken: "t".repeat(43) }],
      ["game:move", { index: 0 }],
      ["room:leave", {}],
      ["game:move", { index: 42 }],
    ];

    for (const [event, payload] of cases) {
      const client = await connect(gateway);
      const replies = await repliesTo(client, event, payload);
      expect(replies.length).toBe(1);
    }
  });

  test("room:activity gets no acknowledgement", async () => {
    const gateway = startGateway();
    const client = await connect(gateway);

    expect(await repliesTo(client, "room:activity", {})).toEqual([]);
    expect(gateway.calls).toContain("recordActivity");
  });
});

describe("room:create, room:join and room:resume (6.2)", () => {
  test("room:join with a full room is refused with ROOM_FULL and leaves the third socket outside", async () => {
    const gateway = startGateway();
    const { code } = await twoPlayers(gateway);

    const third = await connect(gateway);
    expect(await command(third, "room:join", { code, name: "Linus" })).toEqual({
      ok: false,
      error: "ROOM_FULL",
    });
    expect(latestView(third)).toBeUndefined();
  });

  test("room:resume with a token that matches no session is refused with SESSION_INVALID", async () => {
    const gateway = startGateway();
    const { a, code } = await twoPlayers(gateway);
    a.socket.disconnect();

    const back = await connect(gateway);
    expect(await command(back, "room:resume", { code, sessionToken: "x".repeat(43) })).toEqual({
      ok: false,
      error: "SESSION_INVALID",
    });
  });
});

describe("room:state per viewer (ADR 0005)", () => {
  test("each connection gets its own view, and no token appears in any payload", async () => {
    const gateway = startGateway();
    const { a, b, tokenA, tokenB } = await twoPlayers(gateway);

    const viewA = latestView(a) as RoomView;
    const viewB = latestView(b) as RoomView;

    expect(viewA.you.seat).toBe("A");
    expect(viewA.opponent?.name).toBe("Grace");
    expect(viewB.you.seat).toBe("B");
    expect(viewB.opponent?.name).toBe("Ada");

    for (const watched of [a, b]) {
      const everything = JSON.stringify(watched.log);
      expect(everything).not.toContain(tokenA);
      expect(everything).not.toContain(tokenB);
      expect(everything).not.toContain("sessionToken");
    }
  });

  test("a move gets its rule error as the ack, and both screens show the same phase", async () => {
    // Game 1 sits in `starting` after the second join. The service does not yet move it to
    // `playing` after START_DELAY_MS (see the todo in the game:move block), so the gateway's answer
    // here is GAME_NOT_ACTIVE. The move itself is covered by the service tests.
    const gateway = startGateway();
    const { a, b } = await twoPlayers(gateway);

    const view = latestView(a) as RoomView;
    const mover = view.you.mark === view.turn ? a : b;
    const other = mover === a ? b : a;

    expect(await command(mover, "game:move", { index: 4 })).toEqual({
      ok: false,
      error: "GAME_NOT_ACTIVE",
    });
    await flush(other);
    const otherView = latestView(other) as RoomView;
    expect(otherView.phase).toBe((latestView(mover) as RoomView).phase);
    expect(otherView.board?.[4]).toBeNull();
  });
});

describe("game:move over the wire (6.2)", () => {
  test("a legal move is acknowledged and both screens show it", async () => {
    const gateway = startGateway();
    const { mover, other, moverMark, code } = await playingGame(gateway);

    expect(await command(mover, "game:move", { index: 4 })).toEqual({ ok: true });
    await flush(other);

    for (const watched of [mover, other]) {
      const view = latestView(watched) as RoomView;
      expect(view.board?.[4]).toBe(moverMark);
      expect(view.turn).not.toBe(moverMark);
    }
    expect(gateway.service.viewFor(code, "A")?.phase).toBe("playing");
  });

  test("a move out of turn is refused with NOT_YOUR_TURN", async () => {
    const gateway = startGateway();
    const { mover } = await playingGame(gateway);

    expect(await command(mover, "game:move", { index: 4 })).toEqual({ ok: true });
    expect(await command(mover, "game:move", { index: 0 })).toEqual({
      ok: false,
      error: "NOT_YOUR_TURN",
    });
  });

  test("a move on an occupied cell is refused with CELL_TAKEN", async () => {
    const gateway = startGateway();
    const { mover, other } = await playingGame(gateway);

    expect(await command(mover, "game:move", { index: 4 })).toEqual({ ok: true });
    expect(await command(other, "game:move", { index: 4 })).toEqual({
      ok: false,
      error: "CELL_TAKEN",
    });
  });

  test("while the opponent is away a move is refused with OPPONENT_AWAY", async () => {
    const gateway = startGateway();
    const { mover, other } = await playingGame(gateway);

    other.socket.disconnect();
    await waitFor(
      mover,
      () => eventsNamed(mover, "room:opponent_disconnected").length === 1,
      "disconnect notice",
    );
    expect(await command(mover, "game:move", { index: 0 })).toEqual({
      ok: false,
      error: "OPPONENT_AWAY",
    });
  });

  test("game:move is limited to 20 calls per second and recovers after the window", async () => {
    const gateway = startGateway();
    const { mover } = await playingGame(gateway);

    // Each call inside the window reaches the service. The first move is legal, and the rest are
    // refused with NOT_YOUR_TURN, which shows they were not rate limited.
    expect(await command(mover, "game:move", { index: 0 })).toEqual({ ok: true });
    for (let i = 1; i < 20; i++) {
      expect((await command(mover, "game:move", { index: 0 })).error).toBe("NOT_YOUR_TURN");
    }
    expect(await command(mover, "game:move", { index: 0 })).toEqual({
      ok: false,
      error: "RATE_LIMITED",
    });

    gateway.setNow(START + 1_000);
    expect((await command(mover, "game:move", { index: 0 })).error).toBe("NOT_YOUR_TURN");
  });

  // The spec (7.2 step 5) says game 1 moves from `starting` to `playing` after START_DELAY_MS.
  // The service does not do this yet, so the game stays in `starting`. This is a known gap, not a
  // passing check. Remove the todo and add a test when the service is fixed.
  test.todo("game 1 moves from starting to playing after START_DELAY_MS (7.2 step 5)");
});

describe("room:activity over the wire (6.2, D11)", () => {
  test("activity moves the inactivity deadline, and calls within 10 seconds are ignored", async () => {
    const gateway = startGateway();
    const { a, code } = await twoPlayers(gateway);
    const deadline = () => gateway.service.viewFor(code, "A")?.inactivityDeadline;
    expect(deadline()).toBe(START + INACTIVITY_MS);

    gateway.setNow(START + 5_000);
    a.socket.emit("room:activity", {});
    await flush(a);
    expect(deadline()).toBe(START + 5_000 + INACTIVITY_MS);

    // Four seconds later is inside the 10-second interval, so this call does nothing.
    gateway.setNow(START + 9_000);
    a.socket.emit("room:activity", {});
    await flush(a);
    expect(deadline()).toBe(START + 5_000 + INACTIVITY_MS);

    // Ten seconds after the accepted call, the next one counts again.
    gateway.setNow(START + 15_000);
    a.socket.emit("room:activity", {});
    await flush(a);
    expect(deadline()).toBe(START + 15_000 + INACTIVITY_MS);
  });
});

describe("membership and closure events (ADR 0005)", () => {
  test("a dropped player is announced, and resuming with the token announces the return", async () => {
    const gateway = startGateway();
    const { a, b, code, tokenA } = await twoPlayers(gateway);

    a.socket.disconnect();
    await waitFor(
      b,
      () => eventsNamed(b, "room:opponent_disconnected").length === 1,
      "disconnect notice",
    );
    expect(eventsNamed(b, "room:opponent_disconnected")[0]).toEqual({ name: "Ada" });

    const back = await connect(gateway);
    const resumed = await command(back, "room:resume", { code, sessionToken: tokenA });
    expect(resumed).toEqual({ ok: true, code, seat: "A" });
    await flush(b);
    expect(eventsNamed(b, "room:opponent_reconnected")).toEqual([{ name: "Ada" }]);

    const backView = latestView(back) as RoomView;
    const otherView = latestView(b) as RoomView;
    expect(backView.you.seat).toBe("A");
    expect(backView.phase).toBe(otherView.phase);
  });

  test("leaving tells the other player, clears the opponent and stops further commands", async () => {
    const gateway = startGateway();
    const { a, b } = await twoPlayers(gateway);

    expect(await command(b, "room:leave", {})).toEqual({ ok: true });
    await flush(a);
    expect(eventsNamed(a, "room:opponent_left")).toEqual([{ name: "Grace" }]);
    expect(latestView(a)?.opponent).toBeNull();

    expect(await command(b, "game:move", { index: 0 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });

  test("an inactive room is closed for everyone in it", async () => {
    const gateway = startGateway();
    const { a, b } = await twoPlayers(gateway);

    gateway.setNow(START + INACTIVITY_MS);
    gateway.service.removeInactiveRooms();

    await flush(a);
    await flush(b);
    expect(eventsNamed(a, "room:closed")).toEqual([{ reason: "inactive" }]);
    expect(eventsNamed(b, "room:closed")).toEqual([{ reason: "inactive" }]);
    expect(await command(a, "game:move", { index: 0 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });
});

describe("rate limits (6.2)", () => {
  test("room:join is limited per socket and refused with RATE_LIMITED past the budget", async () => {
    const gateway = startGateway(2);
    const client = await connect(gateway);

    expect(await command(client, "room:join", { code: "ABCDEF", name: "Grace" })).toEqual({
      ok: false,
      error: "ROOM_NOT_FOUND",
    });
    expect(await command(client, "room:join", { code: "ABCDEF", name: "Grace" })).toEqual({
      ok: false,
      error: "ROOM_NOT_FOUND",
    });
    expect(await command(client, "room:join", { code: "ABCDEF", name: "Grace" })).toEqual({
      ok: false,
      error: "RATE_LIMITED",
    });
  });
});
