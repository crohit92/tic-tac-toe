// Inactivity clock and room removal (build spec 5.2, 7.7; FR-48, FR-49, FR-51; D11; ADR 0006).
// AC-15 and AC-16 at server level. The clock is a fake that the test moves forward, so no test
// waits 30 minutes (ENG-35, ADR 0007).
import { describe, expect, test } from "bun:test";
import type { Room } from "../../../shared/src/protocol";
import { createRoomStore, type RoomStore } from "./roomStore";
import { createRoomService, type RoomEvents, type RoomService } from "./roomService";

const ROOM_INACTIVITY_MS = 1_800_000;
const START = 1_000_000;
const TOKEN_A = "A".repeat(43);
const TOKEN_B = "B".repeat(43);

interface Harness {
  service: RoomService;
  store: RoomStore;
  clock: { now: number };
  draw: { value: number }; // the value every random draw returns (0 gives code AAAAAA)
  closed: Array<{ code: string; reason: string; roomStillStored: boolean }>;
  changed: string[];
}

function makeHarness(): Harness {
  const store = createRoomStore();
  const clock = { now: START };
  const draw = { value: 0 };
  const closed: Harness["closed"] = [];
  const changed: string[] = [];
  const events: RoomEvents = {
    roomChanged: (code) => changed.push(code),
    opponentLeft: () => undefined,
    opponentDisconnected: () => undefined,
    opponentReconnected: () => undefined,
    roomClosed: (code, reason) => {
      // Recorded with the store state seen at the moment of the event: the room must be gone.
      closed.push({ code, reason, roomStillStored: store.getRoom(code) !== undefined });
    },
  };
  const tokens = [TOKEN_A, TOKEN_B];
  const service = createRoomService({
    store,
    now: () => clock.now,
    // Every code character and the X draw take the same value: 0 gives code AAAAAA and X on seat A.
    randomInt: () => draw.value,
    schedule: () => undefined,
    randomToken: () => {
      const next = tokens.shift();
      if (next === undefined) throw new Error("scripted token source ran out");
      return next;
    },
    events,
    config: { roomInactivityMs: ROOM_INACTIVITY_MS, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
  });
  return { service, store, clock, draw, closed, changed };
}

// Creates a room with seat A on sockA. Returns its code.
function createdRoom(h: Harness): string {
  const created = h.service.createRoom({ name: "Ann", socketId: "sockA" });
  if (!created.ok) throw new Error(`setup failed: ${created.error}`);
  return created.code;
}

// Creates a room and seats B on sockB, so both players are connected.
function joinedRoom(h: Harness): string {
  const code = createdRoom(h);
  const joined = h.service.joinRoom({ code, name: "Ben", socketId: "sockB" });
  if (!joined.ok) throw new Error(`setup failed: ${joined.error}`);
  return code;
}

function roomOf(h: Harness, code = "AAAAAA"): Room {
  const room = h.store.getRoom(code);
  if (room === undefined) throw new Error("expected the room to exist");
  return room;
}

// Puts the room in the playing phase, as the (later) start timer will. Existing tests do the same.
function setPlaying(h: Harness, code = "AAAAAA"): void {
  const room = roomOf(h, code);
  room.phase = "playing";
  h.store.saveRoom(room);
}

// Runs the sweep at the given time, moving the fake clock first.
function sweepAt(h: Harness, time: number): void {
  h.clock.now = time;
  h.service.removeInactiveRooms();
}

describe("the room clock is set by every kind of activity (D11, FR-50)", () => {
  test("create sets lastActivityAt to the creation time", () => {
    const h = makeHarness();
    createdRoom(h);
    expect(roomOf(h).lastActivityAt).toBe(START);
  });

  test("join sets lastActivityAt to the join time", () => {
    const h = makeHarness();
    createdRoom(h);
    h.clock.now = START + 5_000;
    h.service.joinRoom({ code: "AAAAAA", name: "Ben", socketId: "sockB" });
    expect(roomOf(h).lastActivityAt).toBe(START + 5_000);
  });

  test("a move sets lastActivityAt to the move time", () => {
    const h = makeHarness();
    joinedRoom(h);
    setPlaying(h);
    h.clock.now = START + 7_000;
    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({ ok: true });
    expect(roomOf(h).lastActivityAt).toBe(START + 7_000);
  });

  test("resume sets lastActivityAt to the resume time", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.handleDisconnect({ socketId: "sockA" });
    h.clock.now = START + 9_000;
    const resumed = h.service.resumeRoom({
      code: "AAAAAA",
      sessionToken: TOKEN_A,
      socketId: "sockA2",
    });
    expect(resumed.ok).toBe(true);
    expect(roomOf(h).lastActivityAt).toBe(START + 9_000);
  });

  test("the last connected player disconnecting sets lastActivityAt to the disconnect time", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.clock.now = START + 2_000;
    h.service.handleDisconnect({ socketId: "sockA" });
    h.clock.now = START + 4_000;
    h.service.handleDisconnect({ socketId: "sockB" });
    expect(roomOf(h).lastActivityAt).toBe(START + 4_000);
  });

  test("a disconnect while the other player is still connected does not change lastActivityAt", () => {
    const h = makeHarness();
    joinedRoom(h);
    const before = roomOf(h).lastActivityAt;
    h.clock.now = START + 4_000;
    h.service.handleDisconnect({ socketId: "sockA" });
    expect(roomOf(h).lastActivityAt).toBe(before);
  });

  test("room:activity from a connected player sets lastActivityAt and publishes no room event", () => {
    const h = makeHarness();
    joinedRoom(h);
    const changesBefore = h.changed.length;
    h.clock.now = START + 60_000;
    h.service.recordActivity({ socketId: "sockB" });
    expect(roomOf(h).lastActivityAt).toBe(START + 60_000);
    expect(h.changed.length).toBe(changesBefore);
  });

  test("room:activity from a socket that is not in a room changes nothing", () => {
    const h = makeHarness();
    joinedRoom(h);
    const before = roomOf(h).lastActivityAt;
    h.clock.now = START + 60_000;
    h.service.recordActivity({ socketId: "stranger" });
    expect(roomOf(h).lastActivityAt).toBe(before);
  });
});

describe("the sweep removes idle rooms (AC-15, AC-16, FR-48, D11)", () => {
  test("a room is kept while now minus lastActivityAt is just under ROOM_INACTIVITY_MS", () => {
    const h = makeHarness();
    createdRoom(h);
    sweepAt(h, START + ROOM_INACTIVITY_MS - 1);
    expect(h.store.getRoom("AAAAAA")).toBeDefined();
    expect(h.closed).toEqual([]);
  });

  test("a room is removed when now minus lastActivityAt is exactly ROOM_INACTIVITY_MS", () => {
    const h = makeHarness();
    createdRoom(h);
    sweepAt(h, START + ROOM_INACTIVITY_MS);
    expect(h.store.getRoom("AAAAAA")).toBeUndefined();
  });

  test("AC-15: a room with both players disconnected is removed 30 minutes after the last disconnect", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.clock.now = START + 1_000;
    h.service.handleDisconnect({ socketId: "sockA" });
    h.clock.now = START + 2_000;
    h.service.handleDisconnect({ socketId: "sockB" });

    sweepAt(h, START + 2_000 + ROOM_INACTIVITY_MS - 1);
    expect(h.store.getRoom("AAAAAA")).toBeDefined();

    sweepAt(h, START + 2_000 + ROOM_INACTIVITY_MS);
    expect(h.store.getRoom("AAAAAA")).toBeUndefined();
  });

  test("AC-16: a room whose player stays connected but idle is removed, and the player is told why", () => {
    const h = makeHarness();
    createdRoom(h);
    sweepAt(h, START + ROOM_INACTIVITY_MS);
    expect(h.store.getRoom("AAAAAA")).toBeUndefined();
    expect(h.closed).toEqual([{ code: "AAAAAA", reason: "inactive", roomStillStored: false }]);
  });

  test("the periodic sweep (runDueTasks) removes idle rooms, not only removeInactiveRooms", () => {
    // The sweep (sweep.ts) calls runDueTasks every interval. Calling removeInactiveRooms directly,
    // as the tests above do, would hide a sweep that never reaches the removal.
    const h = makeHarness();
    createdRoom(h);
    h.clock.now = START + ROOM_INACTIVITY_MS;
    h.service.runDueTasks();
    expect(h.store.getRoom("AAAAAA")).toBeUndefined();
    expect(h.closed).toEqual([{ code: "AAAAAA", reason: "inactive", roomStillStored: false }]);
  });

  test("AC-17 at server level: a connected player's activity keeps the room open past the old deadline", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.handleDisconnect({ socketId: "sockA" });
    h.clock.now = START + ROOM_INACTIVITY_MS - 1_000;
    h.service.recordActivity({ socketId: "sockB" });

    sweepAt(h, START + ROOM_INACTIVITY_MS + 1_000);
    expect(h.store.getRoom("AAAAAA")).toBeDefined();
    expect(h.closed).toEqual([]);
  });

  test("the removal event fires once per room, after the room is deleted", () => {
    const h = makeHarness();
    createdRoom(h);
    sweepAt(h, START + ROOM_INACTIVITY_MS);
    sweepAt(h, START + 2 * ROOM_INACTIVITY_MS);
    expect(h.closed).toHaveLength(1);
    expect(h.closed[0]?.roomStillStored).toBe(false);
  });

  test("only the idle room is removed when two rooms exist", () => {
    const h = makeHarness();
    createdRoom(h);
    // The second room is created later, so it is not idle yet when the first one expires. Its
    // draws give code BBBBBB, so the two rooms have different codes.
    h.clock.now = START + ROOM_INACTIVITY_MS - 10_000;
    h.draw.value = 1;
    const second = h.service.createRoom({ name: "Cy", socketId: "sockC" });
    h.draw.value = 0;
    expect(second).toMatchObject({ ok: true, code: "BBBBBB" });
    expect(h.store.codeExists("AAAAAA")).toBe(true);
    sweepAt(h, START + ROOM_INACTIVITY_MS);
    expect(h.store.listRooms()).toHaveLength(1);
    expect(h.closed.map((c) => c.code)).toEqual(["AAAAAA"]);
  });
});

describe("a removed room is gone for everyone (FR-49, FR-51, 5.2)", () => {
  test("its code is refused with ROOM_NOT_FOUND on join", () => {
    const h = makeHarness();
    createdRoom(h);
    sweepAt(h, START + ROOM_INACTIVITY_MS);
    expect(h.service.joinRoom({ code: "AAAAAA", name: "Ben", socketId: "sockB" })).toEqual({
      ok: false,
      error: "ROOM_NOT_FOUND",
    });
  });

  test("its session tokens are deleted, so resume is refused", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.handleDisconnect({ socketId: "sockA" });
    h.service.handleDisconnect({ socketId: "sockB" });
    // Both seats left at START, so the room is idle from START.
    sweepAt(h, START + ROOM_INACTIVITY_MS);
    expect(h.store.getSession(TOKEN_A)).toBeUndefined();
    expect(h.store.getSession(TOKEN_B)).toBeUndefined();
    expect(
      h.service.resumeRoom({ code: "AAAAAA", sessionToken: TOKEN_A, socketId: "sockA2" }),
    ).toEqual({ ok: false, error: "SESSION_INVALID" });
  });

  test("its socket mappings are dropped, so a move from a connected socket is refused", () => {
    const h = makeHarness();
    joinedRoom(h);
    sweepAt(h, START + ROOM_INACTIVITY_MS);
    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
    expect(h.changed.filter((code) => code === "AAAAAA")).toHaveLength(1); // only the join
  });
});
