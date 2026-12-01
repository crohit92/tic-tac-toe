import { beforeEach, describe, expect, it } from "bun:test";
import type { Socket } from "socket.io-client";
import type { RoomView } from "../../../shared/src/protocol";
import { clearRoom, getRoomStoreState } from "../state/roomStore";
import { createRealtimeClient, type RoomClosedReason } from "./socket";
import { loadSession, saveSession, sessionStorageKey } from "./session";
import { memoryStorage } from "../test/memoryStorage";

const CODE = "ABCDEF";
const TOKEN = "a".repeat(43);
const TOKEN_2 = "b".repeat(43);

interface Emitted {
  event: string;
  payload: unknown;
  ack: (raw: unknown) => void;
}

// Records emits and lets a test answer acknowledgements and fire server events.
class FakeSocket {
  readonly emitted: Emitted[] = [];
  connected = false;
  private readonly handlers = new Map<string, Array<(...args: unknown[]) => void>>();

  on(event: string, handler: (...args: unknown[]) => void): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }

  emit(event: string, payload: unknown, ack: (raw: unknown) => void): this {
    this.emitted.push({ event, payload, ack });
    return this;
  }

  fire(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }

  // Answers the most recent emit of an event with an ack.
  reply(event: string, raw: unknown): void {
    const match = [...this.emitted].reverse().find((item) => item.event === event);
    if (!match) throw new Error(`no emit of ${event}`);
    match.ack(raw);
  }

  lastEmitOf(event: string): Emitted | undefined {
    return [...this.emitted].reverse().find((item) => item.event === event);
  }
}

function setup() {
  const socket = new FakeSocket();
  const client = createRealtimeClient({
    openSocket: () => socket as unknown as Socket,
    now: () => 1_000,
  });
  return { socket, client };
}

function roomView(serverNow: number): RoomView {
  return { code: CODE, timers: { serverNow } } as unknown as RoomView;
}

describe("lib/socket", () => {
  beforeEach(() => {
    globalThis.localStorage = memoryStorage();
    clearRoom();
  });

  describe("create and join", () => {
    it("stores the seat, token and trimmed name after room:create succeeds", async () => {
      const { socket, client } = setup();
      const pending = client.createRoom("  Ada ");

      expect(socket.emitted[0]?.event).toBe("room:create");
      expect(socket.emitted[0]?.payload).toEqual({ name: "  Ada " });

      socket.reply("room:create", { ok: true, code: CODE, seat: "A", sessionToken: TOKEN });
      const ack = await pending;

      expect(ack).toEqual({ ok: true, code: CODE, seat: "A", sessionToken: TOKEN });
      expect(loadSession(CODE)).toEqual({ sessionToken: TOKEN, seat: "A", name: "Ada" });
      expect(globalThis.localStorage.getItem("ttt:name")).toBe("Ada");
    });

    it("stores the seat B after room:join succeeds", async () => {
      const { socket, client } = setup();
      const pending = client.joinRoom(CODE, "Bo");

      socket.reply("room:join", { ok: true, code: CODE, seat: "B", sessionToken: TOKEN_2 });
      await pending;

      expect(loadSession(CODE)).toEqual({ sessionToken: TOKEN_2, seat: "B", name: "Bo" });
    });

    it("stores nothing when the ack is an error", async () => {
      const { socket, client } = setup();
      const pending = client.joinRoom(CODE, "Bo");

      socket.reply("room:join", { ok: false, error: "ROOM_FULL" });
      const ack = await pending;

      expect(ack).toEqual({ ok: false, error: "ROOM_FULL" });
      expect(loadSession(CODE)).toBeNull();
    });

    it("rejects a malformed acknowledgement", async () => {
      const { socket, client } = setup();
      const pending = client.createRoom("Ada");

      socket.reply("room:create", { ok: true, code: "not-a-code" });
      const error = await pending.then(
        () => null,
        (reason: unknown) => reason,
      );
      expect(error instanceof Error ? error.message : null).toBe(
        "Malformed acknowledgement for room:create",
      );
    });
  });

  describe("room:state", () => {
    it("writes the view to the store and computes the server clock offset", () => {
      const { socket, client } = setup();
      client.connect();
      const seen: RoomView[] = [];
      client.onRoomState((view) => seen.push(view));

      const view = roomView(5_000);
      socket.fire("room:state", view);

      expect(getRoomStoreState().view).toBe(view);
      expect(seen).toEqual([view]);
      expect(client.getServerOffsetMs()).toBe(4_000);
    });
  });

  describe("reconnect (FR-32, FR-33)", () => {
    it("does not call room:resume on the first connection", () => {
      const { socket, client } = setup();
      client.connect();
      socket.fire("connect");

      expect(socket.emitted).toHaveLength(0);
    });

    it("calls room:resume with the active room after a reconnect", async () => {
      const { socket, client } = setup();
      client.connect();
      socket.fire("connect");

      const created = client.createRoom("Ada");
      socket.reply("room:create", { ok: true, code: CODE, seat: "A", sessionToken: TOKEN });
      await created;

      socket.fire("disconnect");
      socket.fire("connect");

      const resume = socket.lastEmitOf("room:resume");
      expect(resume?.payload).toEqual({ code: CODE, sessionToken: TOKEN });
      socket.reply("room:resume", { ok: true, code: CODE, seat: "A" });
      expect(loadSession(CODE)).toEqual({ sessionToken: TOKEN, seat: "A", name: "Ada" });
    });

    it("reports connection changes to subscribers", () => {
      const { socket, client } = setup();
      const states: boolean[] = [];
      client.onConnectionChange((connected) => states.push(connected));
      client.connect();

      socket.fire("connect");
      socket.fire("disconnect");

      expect(states).toEqual([true, false]);
    });

    it("does not call room:resume on a reconnect when no room is active", () => {
      const { socket, client } = setup();
      client.connect();
      socket.fire("connect");
      socket.fire("disconnect");
      socket.fire("connect");

      expect(socket.lastEmitOf("room:resume")).toBeUndefined();
    });
  });

  describe("room:resume", () => {
    it("shows the no-longer-available notice and clears the session on ROOM_NOT_FOUND", async () => {
      const { socket, client } = setup();
      saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
      client.connect();
      socket.fire("room:state", roomView(1_000));

      const pending = client.resumeRoom(CODE, TOKEN);
      socket.reply("room:resume", { ok: false, error: "ROOM_NOT_FOUND" });
      const ack = await pending;

      expect(ack).toEqual({ ok: false, error: "ROOM_NOT_FOUND" });
      expect(getRoomStoreState()).toEqual({ view: null, notice: "room_not_found" });
      expect(globalThis.localStorage.getItem(sessionStorageKey(CODE))).toBeNull();
    });

    it("clears the session on SESSION_INVALID without showing the notice", async () => {
      const { socket, client } = setup();
      saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
      client.connect();

      const pending = client.resumeRoom(CODE, TOKEN);
      socket.reply("room:resume", { ok: false, error: "SESSION_INVALID" });
      await pending;

      expect(loadSession(CODE)).toBeNull();
      expect(getRoomStoreState().notice).toBeNull();
    });

    it("keeps the session on RATE_LIMITED", async () => {
      const { socket, client } = setup();
      saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
      client.connect();

      const pending = client.resumeRoom(CODE, TOKEN);
      socket.reply("room:resume", { ok: false, error: "RATE_LIMITED" });
      await pending;

      expect(loadSession(CODE)).toEqual({ sessionToken: TOKEN, seat: "A", name: "Ada" });
      expect(getRoomStoreState().notice).toBeNull();
    });

    it("updates the stored seat from the ack on success", async () => {
      const { socket, client } = setup();
      saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
      client.connect();

      const pending = client.resumeRoom(CODE, TOKEN);
      socket.reply("room:resume", { ok: true, code: CODE, seat: "B" });
      await pending;

      expect(loadSession(CODE)).toEqual({ sessionToken: TOKEN, seat: "B", name: "Ada" });
    });
  });

  describe("leave and close", () => {
    it("clears the session and the view after room:leave succeeds", async () => {
      const { socket, client } = setup();
      client.connect();
      const created = client.createRoom("Ada");
      socket.reply("room:create", { ok: true, code: CODE, seat: "A", sessionToken: TOKEN });
      await created;
      socket.fire("room:state", roomView(1_000));

      const pending = client.leaveRoom();
      socket.reply("room:leave", { ok: true });
      await pending;

      expect(loadSession(CODE)).toBeNull();
      expect(getRoomStoreState().view).toBeNull();
    });

    it("keeps the session when room:leave fails", async () => {
      const { socket, client } = setup();
      saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
      client.connect();
      const resumed = client.resumeRoom(CODE, TOKEN);
      socket.reply("room:resume", { ok: true, code: CODE, seat: "A" });
      await resumed;

      const pending = client.leaveRoom();
      socket.reply("room:leave", { ok: false, error: "NOT_IN_ROOM" });
      await pending;

      expect(loadSession(CODE)).not.toBeNull();
    });

    it("clears the session and the view on room:closed and reports the reason", async () => {
      const { socket, client } = setup();
      client.connect();
      const reasons: RoomClosedReason[] = [];
      client.onRoomClosed((reason) => reasons.push(reason));

      const created = client.createRoom("Ada");
      socket.reply("room:create", { ok: true, code: CODE, seat: "A", sessionToken: TOKEN });
      await created;
      socket.fire("room:state", roomView(1_000));

      socket.fire("room:closed", { reason: "inactive" });

      expect(reasons).toEqual(["inactive"]);
      expect(loadSession(CODE)).toBeNull();
      expect(getRoomStoreState().view).toBeNull();
    });

    it("shows the closed screen for an inactive close", async () => {
      const { socket, client } = setup();
      client.connect();
      const created = client.createRoom("Ada");
      socket.reply("room:create", { ok: true, code: CODE, seat: "A", sessionToken: TOKEN });
      await created;

      socket.fire("room:closed", { reason: "inactive" });

      expect(getRoomStoreState().notice).toBe("closed_inactive");
    });

    it("does not show the closed screen for an empty close", async () => {
      const { socket, client } = setup();
      client.connect();
      const created = client.createRoom("Ada");
      socket.reply("room:create", { ok: true, code: CODE, seat: "A", sessionToken: TOKEN });
      await created;

      socket.fire("room:closed", { reason: "empty" });

      expect(getRoomStoreState().notice).toBeNull();
      expect(loadSession(CODE)).toBeNull();
    });
  });

  describe("activity", () => {
    it("emits room:activity with an empty payload and no ack while connected", () => {
      const { socket, client } = setup();
      client.connect();
      socket.connected = true;

      client.sendActivity();

      expect(socket.emitted).toHaveLength(1);
      expect(socket.emitted[0]?.event).toBe("room:activity");
      expect(socket.emitted[0]?.payload).toEqual({});
      expect(client.isConnected()).toBe(true);
    });

    it("sends nothing while disconnected", () => {
      const { socket, client } = setup();
      client.connect();
      socket.connected = false;

      client.sendActivity();

      expect(socket.emitted).toHaveLength(0);
      expect(client.isConnected()).toBe(false);
    });
  });

  describe("moves", () => {
    it("sends game:move with the index and returns the ack", async () => {
      const { socket, client } = setup();
      const pending = client.sendMove(4);

      expect(socket.emitted[0]?.event).toBe("game:move");
      expect(socket.emitted[0]?.payload).toEqual({ index: 4 });

      socket.reply("game:move", { ok: false, error: "NOT_YOUR_TURN" });
      expect(await pending).toEqual({ ok: false, error: "NOT_YOUR_TURN" });
    });
  });
});
