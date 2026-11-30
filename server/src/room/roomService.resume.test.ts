// Unit tests for disconnect and resume (build spec 7.4, 7.8; FR-30 to FR-34, D4, D6, D11; AC-11,
// AC-12, AC-17; ADR 0003, ADR 0006, ADR 0007). Each test builds its own store, clock and fakes
// (ENG-15). Random values are scripted, and the clock is a variable the test moves (ENG-13).
import { describe, expect, test } from "bun:test";
import type { Room } from "../../../shared/src/protocol";
import { createRoomStore, type RoomStore } from "./roomStore";
import { createRoomService, type RoomEvents, type RoomService } from "./roomService";

const ROOM = "K7Q4MR";
// Index of each character in ROOM_CODE_ALPHABET: K7Q4MR.
const CODE_K7Q4MR = [9, 29, 14, 26, 11, 15];
const TOKEN_A = "A".repeat(43);
const TOKEN_B = "B".repeat(43);
const TOKEN_OTHER = "C".repeat(43);
const WAIT_FOREVER_MS = 5 * 60 * 60 * 1000; // five hours: far past the 30-minute inactivity limit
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
    opponentLeft: () => undefined,
    opponentDisconnected: (code, name) => log.push(`opponentDisconnected:${code}:${name}`),
    opponentReconnected: (code, name) => log.push(`opponentReconnected:${code}:${name}`),
    roomClosed: () => undefined,
  };
  const randomQueue = [...CODE_K7Q4MR, 0]; // six code characters, then X goes to seat A
  const tokenQueue = [TOKEN_A, TOKEN_B, TOKEN_OTHER];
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

// Two players joined. The join leaves the room in "starting"; the start delay (OQ-3) has no timer
// in the service yet, so the setup moves the room to "playing" directly, as roomService.test does.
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

// Plays the given moves; each is [socketId, index]. Fails the test if one is refused.
function play(h: Harness, moves: [string, number][]): void {
  for (const [socketId, index] of moves) {
    const result = h.service.applyMove({ socketId, index });
    if (!result.ok) throw new Error(`setup move ${index} by ${socketId} refused: ${result.error}`);
  }
}

// Seat A is X and moves first (D1 scripted above). Leaves the room in "playing", turn O.
function playingRoom(h: Harness): void {
  joinedRoom(h);
  play(h, [
    ["sockA", 0],
    ["sockB", 3],
    ["sockA", 1],
  ]);
}

// From playingRoom, seat A completes the top row and the room enters the game-over countdown.
function countdownRoom(h: Harness): void {
  playingRoom(h);
  play(h, [
    ["sockB", 4],
    ["sockA", 2],
  ]);
}

describe("handleDisconnect pauses the game (AC-11, FR-30, FR-31, D4)", () => {
  test("the last socket of a seat dropping during play sets paused_disconnect for that seat", () => {
    const h = makeHarness();
    playingRoom(h);

    h.service.handleDisconnect({ socketId: "sockB" });

    const room = roomOf(h);
    expect(room.phase).toBe("paused_disconnect");
    expect(room.phaseBeforePause).toBe("playing");
    expect(room.pausedFor).toBe("B");
    expect(room.players.B?.connected).toBe(false);
    expect(room.players.B?.connectedSince).toBeNull();
  });

  test("a move by the remaining player is rejected with OPPONENT_AWAY", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });

    expect(h.service.applyMove({ socketId: "sockA", index: 4 })).toEqual({
      ok: false,
      error: "OPPONENT_AWAY",
    });
  });

  test("a move by the disconnected player is refused because its socket is gone", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });

    expect(h.service.applyMove({ socketId: "sockB", index: 4 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });

  test("a pause during the starting phase or the countdown keeps the phase to return to", () => {
    const starting = makeHarness();
    starting.service.createRoom({ name: "Ann", socketId: "sockA" });
    starting.service.joinRoom({ code: ROOM, name: "Bo", socketId: "sockB" });
    expect(roomOf(starting).phase).toBe("starting");
    starting.service.handleDisconnect({ socketId: "sockB" });
    expect(roomOf(starting).phaseBeforePause).toBe("starting");

    const countdown = makeHarness();
    countdownRoom(countdown);
    expect(roomOf(countdown).phase).toBe("game_over_countdown");
    countdown.service.handleDisconnect({ socketId: "sockB" });
    expect(roomOf(countdown).phase).toBe("paused_disconnect");
    expect(roomOf(countdown).phaseBeforePause).toBe("game_over_countdown");
  });

  test("a drop while waiting for an opponent does not pause, because no game is running", () => {
    const h = makeHarness();
    h.service.createRoom({ name: "Ann", socketId: "sockA" });

    h.service.handleDisconnect({ socketId: "sockA" });

    const room = roomOf(h);
    expect(room.phase).toBe("waiting_for_opponent");
    expect(room.phaseBeforePause).toBeNull();
    expect(room.pausedFor).toBeNull();
  });

  test("the time the player was connected is closed into timeAccumulatedMs (A2)", () => {
    const h = makeHarness();
    playingRoom(h);
    h.clock.now = START + 4_000;

    h.service.handleDisconnect({ socketId: "sockB" });

    expect(roomOf(h).players.B).toMatchObject({
      connected: false,
      connectedSince: null,
      timeAccumulatedMs: 4_000,
    });
  });

  test("a second tab on the same seat keeps the seat connected, so nothing pauses", () => {
    const h = makeHarness();
    playingRoom(h);
    // Seat B opens a second socket by resuming with its token.
    expect(h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "sockB2" })).toEqual(
      { ok: true, code: ROOM, seat: "B" },
    );

    h.service.handleDisconnect({ socketId: "sockB" });

    expect(roomOf(h).phase).toBe("playing");
    expect(roomOf(h).players.B?.connected).toBe(true);
  });

  test("the disconnect publishes opponentDisconnected and roomChanged after the room is saved", () => {
    const h = makeHarness();
    playingRoom(h);
    h.log.length = 0;

    h.service.handleDisconnect({ socketId: "sockB" });

    expect(h.log).toEqual(["opponentDisconnected:K7Q4MR:Bo", "roomChanged:K7Q4MR"]);
  });

  test("a socket that is not in a room is ignored", () => {
    const h = makeHarness();
    playingRoom(h);
    h.log.length = 0;

    h.service.handleDisconnect({ socketId: "stranger" });

    expect(roomOf(h).phase).toBe("playing");
    expect(h.log).toEqual([]);
  });
});

describe("resumeRoom restores the seat (AC-12, FR-32, FR-33, 7.4)", () => {
  test("the correct token restores the seat, the phase, the board and the scores", () => {
    const h = makeHarness();
    playingRoom(h);
    const before = roomOf(h);
    h.service.handleDisconnect({ socketId: "sockB" });

    const result = h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "sockB2" });

    expect(result).toEqual({ ok: true, code: ROOM, seat: "B" });
    const after = roomOf(h);
    expect(after.phase).toBe("playing");
    expect(after.phaseBeforePause).toBeNull();
    expect(after.pausedFor).toBeNull();
    expect(after.game?.board).toEqual(before.game?.board);
    expect(after.game?.turn).toBe(before.game?.turn);
    expect(after.players.B).toMatchObject({ name: "Bo", mark: "O", wins: 0, connected: true });
    expect(after.draws).toBe(before.draws);
    expect(after.gamesCompleted).toBe(before.gamesCompleted);
  });

  test("the resumed socket can move again, and it is mapped to its seat", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });
    h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "sockB2" });

    expect(h.service.applyMove({ socketId: "sockB2", index: 4 })).toEqual({ ok: true });
    expect(roomOf(h).game?.board[4]).toBe("O");
  });

  test("timers keep the time already spent and start running again on resume (A2, 7.8)", () => {
    const h = makeHarness();
    playingRoom(h);
    h.clock.now = START + 5_000;
    h.service.handleDisconnect({ socketId: "sockB" });
    h.clock.now = START + 60_000; // away for a minute: this time is not counted

    h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "sockB2" });
    h.clock.now = START + 62_000;

    const room = roomOf(h);
    expect(room.players.B).toMatchObject({
      connected: true,
      connectedSince: START + 60_000,
      timeAccumulatedMs: 5_000,
    });
  });

  test("a resume during the game-over countdown returns to the countdown with the same deadline and score", () => {
    const h = makeHarness();
    countdownRoom(h);
    const beforeDrop = roomOf(h);
    expect(beforeDrop.players.A?.wins).toBe(1);
    h.service.handleDisconnect({ socketId: "sockA" });

    h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_A, socketId: "sockA2" });

    const after = roomOf(h);
    expect(after.phase).toBe("game_over_countdown");
    expect(after.nextGameAt).toBe(beforeDrop.nextGameAt);
    expect(after.players.A?.wins).toBe(1);
    expect(after.gamesCompleted).toBe(1);
    expect(after.game?.status).toBe("won");
  });

  test("a resume while the other seat is still away keeps waiting for that seat (FR-31)", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockA" });
    h.service.handleDisconnect({ socketId: "sockB" });

    h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_A, socketId: "sockA2" });

    const room = roomOf(h);
    expect(room.phase).toBe("paused_disconnect");
    expect(room.pausedFor).toBe("B");
    expect(h.service.applyMove({ socketId: "sockA2", index: 4 })).toEqual({
      ok: false,
      error: "OPPONENT_AWAY",
    });
  });

  test("the resume publishes opponentReconnected and roomChanged after the room is saved", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });
    h.log.length = 0;

    h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "sockB2" });

    expect(h.log).toEqual(["opponentReconnected:K7Q4MR:Bo", "roomChanged:K7Q4MR"]);
  });

  test("resume after a refresh counts as activity (FR-50, D11)", () => {
    const h = makeHarness();
    playingRoom(h);
    h.clock.now = START + 10_000;
    h.service.handleDisconnect({ socketId: "sockB" });
    h.clock.now = START + 20_000;

    h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "sockB2" });

    expect(roomOf(h).lastActivityAt).toBe(START + 20_000);
  });
});

describe("resumeRoom refuses a bad token (AC-12, SESSION_INVALID)", () => {
  test("a wrong token returns SESSION_INVALID and changes nothing", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });
    const before = roomOf(h);

    const result = h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_OTHER, socketId: "x" });

    expect(result).toEqual({ ok: false, error: "SESSION_INVALID" });
    expect(roomOf(h)).toEqual(before);
    expect(h.service.applyMove({ socketId: "x", index: 4 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });

  test("a token for a different room returns SESSION_INVALID", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });

    expect(
      h.service.resumeRoom({ code: "ABCDEF", sessionToken: TOKEN_B, socketId: "sockB2" }),
    ).toEqual({ ok: false, error: "SESSION_INVALID" });
  });

  test("a token the server never issued returns SESSION_INVALID", () => {
    const h = makeHarness();
    playingRoom(h);

    expect(
      h.service.resumeRoom({ code: ROOM, sessionToken: "Z".repeat(43), socketId: "x" }),
    ).toEqual({ ok: false, error: "SESSION_INVALID" });
  });

  test("a valid token whose room is gone returns ROOM_NOT_FOUND", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });
    h.store.deleteRoom(ROOM);

    expect(h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "x" })).toEqual({
      ok: false,
      error: "ROOM_NOT_FOUND",
    });
  });

  test("a paused seat is not free: a third player is still refused with ROOM_FULL (FR-34)", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });

    expect(h.service.joinRoom({ code: ROOM, name: "Cy", socketId: "sockC" })).toEqual({
      ok: false,
      error: "ROOM_FULL",
    });
  });
});

describe("the game waits indefinitely (D4)", () => {
  test("a paused room stays paused for hours and resume still works", () => {
    const h = makeHarness();
    playingRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });
    h.clock.now += WAIT_FOREVER_MS;

    expect(roomOf(h).phase).toBe("paused_disconnect");
    expect(h.service.applyMove({ socketId: "sockA", index: 4 })).toEqual({
      ok: false,
      error: "OPPONENT_AWAY",
    });

    expect(h.service.resumeRoom({ code: ROOM, sessionToken: TOKEN_B, socketId: "sockB2" })).toEqual(
      { ok: true, code: ROOM, seat: "B" },
    );
    expect(roomOf(h).phase).toBe("playing");
  });

  test("when both players are gone, the inactivity clock starts at the last disconnect (D11)", () => {
    const h = makeHarness();
    playingRoom(h);
    h.clock.now = START + 1_000;
    h.service.handleDisconnect({ socketId: "sockA" });
    h.clock.now = START + 2_000;
    h.service.handleDisconnect({ socketId: "sockB" });

    expect(roomOf(h).lastActivityAt).toBe(START + 2_000);
  });

  test("the disconnect of the first player does not reset the inactivity clock while the other is connected", () => {
    const h = makeHarness();
    playingRoom(h);
    const lastBefore = roomOf(h).lastActivityAt;
    h.clock.now = START + 9_000;

    h.service.handleDisconnect({ socketId: "sockB" });

    expect(roomOf(h).lastActivityAt).toBe(lastBefore);
  });
});
