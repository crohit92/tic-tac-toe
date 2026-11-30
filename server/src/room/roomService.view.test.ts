// Unit tests for the per-viewer room view (build spec 6.4; ADR 0005; module architecture 4.4).
// The view is what room:state carries. It must show each viewer their own seat, must never carry a
// session token, and must use the injected clock. Each test builds its own service (ENG-15).
import { describe, expect, test } from "bun:test";
import type { RoomView } from "../../../shared/src/protocol";
import { createRoomStore } from "./roomStore";
import { createRoomService, type RoomService } from "./roomService";

const TOKEN_A = "TOKEN-A-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const TOKEN_B = "TOKEN-B-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const INACTIVITY_MS = 1_800_000;

interface Harness {
  service: RoomService;
  setNow(time: number): void;
}

function makeHarness(): Harness {
  let now = 1_000;
  let draws = 0;
  const tokens = [TOKEN_A, TOKEN_B];
  const service = createRoomService({
    store: createRoomStore(),
    now: () => now,
    // Deterministic draws (ENG-13). The values only need to produce a valid room code.
    randomInt: (max) => {
      draws += 1;
      return (draws * 7) % max;
    },
    randomToken: () => tokens.shift() ?? "unused-token-cccccccccccccccccccccccccccccccc",
    schedule: () => undefined,
    events: {
      roomChanged: () => undefined,
      opponentLeft: () => undefined,
      opponentDisconnected: () => undefined,
      opponentReconnected: () => undefined,
      roomClosed: () => undefined,
    },
    config: { roomInactivityMs: INACTIVITY_MS, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
  });
  return {
    service,
    setNow: (time) => {
      now = time;
    },
  };
}

// Creates a room with both seats filled, so game 1 is open.
function twoSeatRoom(harness: Harness): string {
  const created = harness.service.createRoom({ name: "Ada", socketId: "sock-a" });
  if (!created.ok) throw new Error("create failed");
  const joined = harness.service.joinRoom({
    code: created.code,
    name: "Grace",
    socketId: "sock-b",
  });
  if (!joined.ok) throw new Error("join failed");
  return created.code;
}

describe("viewFor", () => {
  test("returns undefined for an unknown room and for an empty seat", () => {
    const { service } = makeHarness();
    const created = service.createRoom({ name: "Ada", socketId: "sock-a" });
    if (!created.ok) throw new Error("create failed");

    expect(service.viewFor("ZZZZZZ", "A")).toBeUndefined();
    expect(service.viewFor(created.code, "B")).toBeUndefined();
  });

  test("each viewer sees their own seat and the opponent's public fields", () => {
    const harness = makeHarness();
    const code = twoSeatRoom(harness);

    const viewA = harness.service.viewFor(code, "A") as RoomView;
    const viewB = harness.service.viewFor(code, "B") as RoomView;

    expect(viewA.you.seat).toBe("A");
    expect(viewA.you.name).toBe("Ada");
    expect(viewA.opponent).toEqual({
      seat: "B",
      name: "Grace",
      mark: viewB.you.mark,
      connected: true,
    });
    expect(viewB.you.seat).toBe("B");
    expect(viewB.you.name).toBe("Grace");
    expect(viewB.opponent?.name).toBe("Ada");
    // The two seats hold opposite marks (D1).
    expect(viewA.you.mark).not.toBeNull();
    expect(viewA.you.mark).not.toBe(viewB.you.mark);
    expect(viewA.board).toEqual([null, null, null, null, null, null, null, null, null]);
    expect(viewA.phase).toBe("starting");
  });

  test("a view never contains a session token", () => {
    const harness = makeHarness();
    const code = twoSeatRoom(harness);

    for (const seat of ["A", "B"] as const) {
      const serialised = JSON.stringify(harness.service.viewFor(code, seat));
      expect(serialised).not.toContain(TOKEN_A);
      expect(serialised).not.toContain(TOKEN_B);
      expect(serialised).not.toContain("sessionToken");
    }
  });

  test("timers use the injected clock and show which seat is running", () => {
    const harness = makeHarness();
    const code = twoSeatRoom(harness);

    harness.setNow(4_000);
    const view = harness.service.viewFor(code, "A") as RoomView;

    expect(view.timers.serverNow).toBe(4_000);
    expect(view.timers.A).toEqual({ totalMs: 3_000, running: true });
    expect(view.timers.B).toEqual({ totalMs: 3_000, running: true });
    expect(view.timers.combinedMs).toBe(6_000);
  });

  test("inactivityDeadline is lastActivityAt plus the room inactivity period", () => {
    const harness = makeHarness();
    const code = twoSeatRoom(harness);

    const view = harness.service.viewFor(code, "A") as RoomView;

    // The join happened at time 1_000, so that is the last activity.
    expect(view.inactivityDeadline).toBe(1_000 + INACTIVITY_MS);
  });

  test("while a player is away, pausedFor names that seat for both viewers", () => {
    const harness = makeHarness();
    const code = twoSeatRoom(harness);
    harness.setNow(5_000);
    harness.service.handleDisconnect({ socketId: "sock-b" });

    const viewA = harness.service.viewFor(code, "A") as RoomView;
    const viewB = harness.service.viewFor(code, "B") as RoomView;

    expect(viewA.phase).toBe("paused_disconnect");
    expect(viewA.pausedFor).toEqual({ seat: "B", name: "Grace" });
    expect(viewA.opponent?.connected).toBe(false);
    expect(viewB.pausedFor).toEqual({ seat: "B", name: "Grace" });
  });

  test("scores are the same for both viewers and start at zero", () => {
    const harness = makeHarness();
    const code = twoSeatRoom(harness);

    const viewA = harness.service.viewFor(code, "A") as RoomView;
    const viewB = harness.service.viewFor(code, "B") as RoomView;

    expect(viewA.scores).toEqual(viewB.scores);
    expect(viewA.scores.A.wins).toBe(0);
    expect(viewA.scores.B.wins).toBe(0);
    expect(viewA.scores.draws).toBe(0);
    expect(viewA.scores.gamesCompleted).toBe(0);
  });
});
