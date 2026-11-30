// Unit tests for room:leave (build spec 7.6; FR-46, FR-47, A5, A6, A7; AC-14). Each test builds its
// own store, clock and fakes (ENG-15). Random values are scripted, and the clock is a variable the
// test moves (ENG-13).
import { describe, expect, test } from "bun:test";
import type { Room } from "../../../shared/src/protocol";
import { createRoomStore, type RoomStore } from "./roomStore";
import { createRoomService, type RoomEvents, type RoomService } from "./roomService";

const ROOM = "K7Q4MR";
// Index of each character in ROOM_CODE_ALPHABET: K7Q4MR.
const CODE_K7Q4MR = [9, 29, 14, 26, 11, 15];
const TOKEN_A = "A".repeat(43);
const TOKEN_B = "B".repeat(43);
const TOKEN_C = "C".repeat(43);
const START = 1_000;

interface Harness {
  service: RoomService;
  store: RoomStore;
  clock: { now: number };
  log: string[];
}

function makeHarness(): Harness {
  const store = createRoomStore();
  const clock = { now: START };
  const log: string[] = [];
  const events: RoomEvents = {
    roomChanged: (code) => log.push(`roomChanged:${code}`),
    opponentLeft: (code, name) => log.push(`opponentLeft:${code}:${name}`),
    opponentDisconnected: (code, name) => log.push(`opponentDisconnected:${code}:${name}`),
    opponentReconnected: (code, name) => log.push(`opponentReconnected:${code}:${name}`),
    roomClosed: (code, reason) => log.push(`roomClosed:${code}:${reason}`),
  };
  // Six code characters, then one X-seat draw per time a second player arrives (seat A gets X).
  const randomQueue = [...CODE_K7Q4MR, 0, 0];
  const tokenQueue = [TOKEN_A, TOKEN_B, TOKEN_C];
  const service = createRoomService({
    store,
    now: () => clock.now,
    randomInt: (max) => {
      const next = randomQueue.shift();
      if (next === undefined || next >= max) throw new Error("scripted random source failed");
      return next;
    },
    schedule: () => undefined,
    randomToken: () => {
      const next = tokenQueue.shift();
      if (next === undefined) throw new Error("scripted token source ran out");
      return next;
    },
    events,
    config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
  });
  return { service, store, clock, log };
}

// Ann (seat A, socket sockA) and Bo (seat B, socket sockB) are in the room. The join leaves the room
// in "starting"; the setup moves it to "playing", as the other service tests do.
function joinedRoom(h: Harness): void {
  const created = h.service.createRoom({ name: "Ann", socketId: "sockA" });
  if (!created.ok) throw new Error(`setup failed: ${created.error}`);
  const joined = h.service.joinRoom({ code: ROOM, name: "Bo", socketId: "sockB" });
  if (!joined.ok) throw new Error(`setup failed: ${joined.error}`);
  const room = roomOf(h);
  room.phase = "playing";
  h.store.saveRoom(room);
}

function roomOf(h: Harness): Room {
  const room = h.store.getRoom(ROOM);
  if (room === undefined) throw new Error("setup failed: no room");
  return room;
}

describe("leaveRoom clears the seat (A5, FR-46, 7.6 step 2)", () => {
  test("the leaver's seat is empty and its token is deleted", () => {
    const h = makeHarness();
    joinedRoom(h);

    expect(h.service.leaveRoom({ socketId: "sockA" })).toEqual({ ok: true });

    const room = roomOf(h);
    expect(room.players.A).toBeNull();
    expect(room.players.B).not.toBeNull();
    expect(h.store.getSession(TOKEN_A)).toBeUndefined();
  });

  test("the leaver cannot resume the seat with the old token", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.leaveRoom({ socketId: "sockA" });

    expect(
      h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_A, socketId: "sockNew" }),
    ).toEqual({ ok: false, error: "SESSION_INVALID" });
  });

  test("a socket that left is no longer in the room", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.leaveRoom({ socketId: "sockA" });

    expect(h.service.leaveRoom({ socketId: "sockA" })).toEqual({ ok: false, error: "NOT_IN_ROOM" });
    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });

  test("another tab of the same seat is also removed from the room", () => {
    const h = makeHarness();
    joinedRoom(h);
    const resumed = h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_A, socketId: "sockA2" });
    expect(resumed.ok).toBe(true);

    h.service.leaveRoom({ socketId: "sockA" });

    expect(h.service.applyMove({ socketId: "sockA2", index: 0 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });

  test("a socket not in any room gets NOT_IN_ROOM and changes nothing", () => {
    const h = makeHarness();
    joinedRoom(h);
    const before = h.log.length;

    expect(h.service.leaveRoom({ socketId: "stranger" })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
    expect(h.log.length).toBe(before);
    expect(roomOf(h).players.A).not.toBeNull();
  });
});

describe("leaveRoom tells the other player (AC-14, FR-47, 6.3)", () => {
  test("the other player gets opponent_left with the leaver's name, then the room changes", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.log.length = 0;

    h.service.leaveRoom({ socketId: "sockA" });

    expect(h.log).toEqual([`opponentLeft:${ROOM}:Ann`, `roomChanged:${ROOM}`]);
  });

  test("the remaining player is waiting for an opponent and the room keeps its scores (A7)", () => {
    const h = makeHarness();
    joinedRoom(h);
    const room = roomOf(h);
    room.players.A!.wins = 2;
    room.draws = 1;
    room.gamesCompleted = 3;
    h.store.saveRoom(room);

    h.service.leaveRoom({ socketId: "sockB" });

    const after = roomOf(h);
    expect(after.phase).toBe("waiting_for_opponent");
    expect(after.players.A!.wins).toBe(2);
    expect(after.draws).toBe(1);
    expect(after.gamesCompleted).toBe(3);
    expect(after.lastActivityAt).toBe(START);
  });
});

describe("leaveRoom abandons the game in progress (A6, FR-47)", () => {
  test("a game in progress is abandoned and the scorecard is not changed", () => {
    const h = makeHarness();
    joinedRoom(h);
    expect(roomOf(h).game?.status).toBe("in_progress");

    h.service.leaveRoom({ socketId: "sockA" });

    const after = roomOf(h);
    expect(after.game?.status).toBe("abandoned");
    expect(after.phase).toBe("waiting_for_opponent");
    expect(after.players.B!.wins).toBe(0);
  });

  // A disconnected socket has no room to send room:leave from, so the connected player is the one
  // who leaves while the other seat is away. The paused game is abandoned and the seat stays held
  // by the away player until it is also left (the away player's own socket is gone).
  test("a paused game is abandoned when the connected player leaves (A6)", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });
    expect(roomOf(h).phase).toBe("paused_disconnect");
    const room = roomOf(h);
    room.players.A!.wins = 1;
    h.store.saveRoom(room);
    h.log.length = 0;

    h.service.leaveRoom({ socketId: "sockA" });

    const after = roomOf(h);
    expect(after.game?.status).toBe("abandoned");
    expect(after.phase).toBe("waiting_for_opponent");
    expect(after.phaseBeforePause).toBeNull();
    expect(after.pausedFor).toBeNull();
    expect(after.players.A).toBeNull();
    expect(after.players.B!.wins).toBe(0);
    expect(h.log).toEqual([`opponentLeft:${ROOM}:Ann`, `roomChanged:${ROOM}`]);
  });

  test("a finished game waiting for its countdown is not abandoned, and the countdown is cleared", () => {
    const h = makeHarness();
    joinedRoom(h);
    const room = roomOf(h);
    room.game!.status = "won";
    room.game!.winner = "X";
    room.phase = "game_over_countdown";
    room.nextGameAt = START + 10_000;
    h.store.saveRoom(room);

    h.service.leaveRoom({ socketId: "sockB" });

    const after = roomOf(h);
    expect(after.game?.status).toBe("won");
    expect(after.phase).toBe("waiting_for_opponent");
    expect(after.nextGameAt).toBeNull();
  });
});

describe("leaveRoom deletes an empty room (AC-14, A5, FR-48)", () => {
  test("when both players leave, the room is deleted and its code is rejected", () => {
    const h = makeHarness();
    joinedRoom(h);

    h.service.leaveRoom({ socketId: "sockA" });
    h.log.length = 0;
    expect(h.service.leaveRoom({ socketId: "sockB" })).toEqual({ ok: true });

    expect(h.store.getRoom(ROOM)).toBeUndefined();
    expect(h.store.getSession(TOKEN_B)).toBeUndefined();
    expect(h.log).toEqual([`roomClosed:${ROOM}:empty`]);
    expect(h.service.joinRoom({ code: ROOM, name: "Cy", socketId: "sockC" })).toEqual({
      ok: false,
      error: "ROOM_NOT_FOUND",
    });
    expect(h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "x" })).toEqual({
      ok: false,
      error: "SESSION_INVALID",
    });
  });

  test("the room is deleted when the second player leaves first", () => {
    const h = makeHarness();
    joinedRoom(h);

    h.service.leaveRoom({ socketId: "sockB" });
    h.service.leaveRoom({ socketId: "sockA" });

    expect(h.store.getRoom(ROOM)).toBeUndefined();
    expect(h.log.at(-1)).toBe(`roomClosed:${ROOM}:empty`);
  });

  test("the room is not deleted while the other seat still holds a player", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });

    h.service.leaveRoom({ socketId: "sockA" });

    expect(h.store.getRoom(ROOM)).toBeDefined();
    expect(h.log.some((entry) => entry.startsWith("roomClosed"))).toBe(false);
  });
});

describe("a freed seat can be taken while the room exists (A5)", () => {
  test("a new player takes the free seat and a new game starts", () => {
    const h = makeHarness();
    joinedRoom(h);
    h.service.leaveRoom({ socketId: "sockA" });

    const joined = h.service.joinRoom({ code: ROOM, name: "Cy", socketId: "sockC" });

    expect(joined).toEqual({ ok: true, code: ROOM, seat: "A", sessionToken: TOKEN_C });
    const room = roomOf(h);
    expect(room.players.A!.name).toBe("Cy");
    expect(room.players.B!.name).toBe("Bo");
    expect(room.game?.status).toBe("in_progress");
    expect(room.game?.index).toBe(1);
  });
});
