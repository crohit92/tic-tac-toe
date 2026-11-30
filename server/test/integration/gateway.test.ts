// Gateway integration tests (ENG-12, build spec 6.1 to 6.4; ADR 0005; module architecture 4.6).
// A real Bun server runs the Socket.IO gateway, the room service and the rate limiter. Real
// socket.io-client connections drive every command. The clock and the random source are injected,
// so the tests are deterministic (ENG-13). Each test starts its own server (ENG-15).
import { afterEach, describe, expect, test } from "bun:test";
import { io as connectClient, type Socket } from "socket.io-client";
import type { RoomView } from "../../../shared/src/protocol";
import { createRealtime } from "../../src/realtime";
import { createRoomEvents, registerHandlers } from "../../src/socket/handlers";
import { createRateLimiter } from "../../src/socket/rateLimit";
import { createRoomService, type RoomService } from "../../src/room/roomService";
import { createRoomStore } from "../../src/room/roomStore";

interface Gateway {
  url: string;
  service: RoomService;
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
}

interface Ack {
  ok: boolean;
  error?: string;
  code?: string;
  seat?: string;
  sessionToken?: string;
}

const INACTIVITY_MS = 1_800_000;

const servers: Gateway[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  for (const gateway of servers.splice(0)) await gateway.stop();
});

// Starts a gateway. `joinLimit` sets the room:join budget (6.2 uses 10 per minute).
function startGateway(joinLimit = 10): Gateway {
  let now = 1_000_000;
  let draws = 0;
  let tokens = 0;
  const calls: string[] = [];

  const realtime = createRealtime({ clientOrigin: "http://localhost:5173" });
  const events = createRoomEvents(realtime.io, () => service);
  const service: RoomService = createRoomService({
    store: createRoomStore(),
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
  const log: Logged[] = [];
  socket.onAny((event: string, payload: unknown) => {
    log.push({ event, payload });
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  return { socket, log };
}

// Sends one command and returns its acknowledgement.
async function command(watched: Watched, event: string, payload: unknown): Promise<Ack> {
  return (await watched.socket.timeout(2_000).emitWithAck(event, payload)) as Ack;
}

// Sends one command with a raw callback, waits, and returns every reply the server sent.
async function repliesTo(watched: Watched, event: string, payload: unknown): Promise<unknown[]> {
  const replies: unknown[] = [];
  watched.socket.emit(event, payload, (reply: unknown) => replies.push(reply));
  await sleep(150);
  return replies;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Polls until the check passes. Fails after two seconds.
async function until(check: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await sleep(10);
  }
}

function eventsNamed(watched: Watched, event: string): unknown[] {
  return watched.log.filter((entry) => entry.event === event).map((entry) => entry.payload);
}

function latestView(watched: Watched): RoomView | undefined {
  return eventsNamed(watched, "room:state").at(-1) as RoomView | undefined;
}

// Two players in one room: A creates it, B joins with the code.
async function twoPlayers(gateway: Gateway) {
  const a = await connect(gateway);
  const created = await command(a, "room:create", { name: "Ada" });
  if (!created.ok || !created.code || !created.sessionToken) throw new Error("create failed");

  const b = await connect(gateway);
  const joined = await command(b, "room:join", { code: created.code, name: "Grace" });
  if (!joined.ok || !joined.sessionToken) throw new Error("join failed");

  return {
    a,
    b,
    code: created.code,
    tokenA: created.sessionToken,
    tokenB: joined.sessionToken,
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

describe("room:state per viewer (ADR 0005)", () => {
  test("each connection gets its own view, and no token appears in any payload", async () => {
    const gateway = startGateway();
    const { a, b, tokenA, tokenB } = await twoPlayers(gateway);

    await until(() => latestView(b) !== undefined, "room:state for B");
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
    // `playing` after START_DELAY_MS (build spec 7.2 step 5, a gap outside this work item), so the
    // gateway's answer here is GAME_NOT_ACTIVE. The move itself is covered by the service tests.
    const gateway = startGateway();
    const { a, b } = await twoPlayers(gateway);
    await until(() => latestView(b) !== undefined, "room:state for B");

    const view = latestView(a) as RoomView;
    const mover = view.you.mark === view.turn ? a : b;
    const other = mover === a ? b : a;

    expect(await command(mover, "game:move", { index: 4 })).toEqual({
      ok: false,
      error: "GAME_NOT_ACTIVE",
    });
    await until(() => latestView(other) !== undefined, "room:state for the other seat");
    const otherView = latestView(other) as RoomView;
    expect(otherView.phase).toBe((latestView(mover) as RoomView).phase);
    expect(otherView.board?.[4]).toBeNull();
  });
});

describe("membership and closure events (ADR 0005)", () => {
  test("a dropped player is announced, and resuming with the token announces the return", async () => {
    const gateway = startGateway();
    const { a, b, code, tokenA } = await twoPlayers(gateway);

    a.socket.disconnect();
    await until(
      () => eventsNamed(b, "room:opponent_disconnected").length === 1,
      "disconnect notice",
    );
    expect(eventsNamed(b, "room:opponent_disconnected")[0]).toEqual({ name: "Ada" });

    const back = await connect(gateway);
    const resumed = await command(back, "room:resume", { code, sessionToken: tokenA });
    expect(resumed).toEqual({ ok: true, code, seat: "A" });
    await until(() => eventsNamed(b, "room:opponent_reconnected").length === 1, "reconnect notice");

    const backView = latestView(back) as RoomView;
    const otherView = latestView(b) as RoomView;
    expect(backView.you.seat).toBe("A");
    expect(backView.phase).toBe(otherView.phase);
  });

  test("leaving tells the other player, clears the opponent and stops further commands", async () => {
    const gateway = startGateway();
    const { a, b } = await twoPlayers(gateway);

    expect(await command(b, "room:leave", {})).toEqual({ ok: true });
    await until(() => eventsNamed(a, "room:opponent_left").length === 1, "opponent_left notice");
    expect(eventsNamed(a, "room:opponent_left")[0]).toEqual({ name: "Grace" });
    expect(latestView(a)?.opponent).toBeNull();

    expect(await command(b, "game:move", { index: 0 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });

  test("an inactive room is closed for everyone in it", async () => {
    const gateway = startGateway();
    const { a, b } = await twoPlayers(gateway);

    gateway.setNow(1_000_000 + INACTIVITY_MS);
    gateway.service.removeInactiveRooms();

    await until(() => eventsNamed(a, "room:closed").length === 1, "room:closed for A");
    await until(() => eventsNamed(b, "room:closed").length === 1, "room:closed for B");
    expect(eventsNamed(a, "room:closed")[0]).toEqual({ reason: "inactive" });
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
