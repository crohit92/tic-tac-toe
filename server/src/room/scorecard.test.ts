// Unit tests for the scorecard (build spec 7.9, 6.4; FR-35 to FR-40; A7, A13; D7).
// Part 1 tests scorecardOf on hand-built rooms. Part 2 drives real games through the room service,
// so each count is checked the way the game produces it. Each test builds its own store and fakes
// (ENG-15), and random values are scripted (ENG-13).
import { describe, expect, test } from "bun:test";
import type { Room } from "../../../shared/src/protocol";
import { createRoomStore, type RoomStore } from "./roomStore";
import { createRoomService, scorecardOf, type RoomEvents, type RoomService } from "./roomService";

// ---------------------------------------------------------------------------
// Part 1: scorecardOf on hand-built rooms
// ---------------------------------------------------------------------------

function emptyRoom(): Room {
  return {
    code: "K7Q4MR",
    createdAt: 0,
    lastActivityAt: 0,
    phase: "waiting_for_opponent",
    phaseBeforePause: null,
    players: { A: null, B: null },
    game: null,
    draws: 0,
    gamesCompleted: 0,
    nextGameAt: null,
    pausedFor: null,
  };
}

function player(seat: "A" | "B", name: string, mark: "X" | "O", wins: number) {
  return {
    seat,
    name,
    mark,
    sessionToken: seat.repeat(43),
    connected: true,
    connectedSince: 0,
    timeAccumulatedMs: 0,
    wins,
  };
}

describe("scorecardOf (FR-35, FR-36, FR-38)", () => {
  test("a new room with no seats filled shows zero wins, zero draws and zero games played", () => {
    expect(scorecardOf(emptyRoom())).toEqual({
      A: { name: null, mark: null, wins: 0 },
      B: { name: null, mark: null, wins: 0 },
      draws: 0,
      gamesCompleted: 0,
    });
  });

  test("shows each seat's name, mark and wins, and the draw and games-played counts from the room", () => {
    const room: Room = {
      ...emptyRoom(),
      players: { A: player("A", "Ann", "X", 2), B: player("B", "Bo", "O", 1) },
      draws: 3,
      gamesCompleted: 6,
    };

    expect(scorecardOf(room)).toEqual({
      A: { name: "Ann", mark: "X", wins: 2 },
      B: { name: "Bo", mark: "O", wins: 1 },
      draws: 3,
      gamesCompleted: 6,
    });
  });

  test("an empty seat next to a filled one shows no name and zero wins", () => {
    const room: Room = { ...emptyRoom(), players: { A: player("A", "Ann", "X", 1), B: null } };

    expect(scorecardOf(room).B).toEqual({ name: null, mark: null, wins: 0 });
  });

  test("does not change the room it reads", () => {
    const room: Room = {
      ...emptyRoom(),
      players: { A: player("A", "Ann", "X", 1), B: player("B", "Bo", "O", 0) },
      draws: 1,
      gamesCompleted: 2,
    };
    const before = structuredClone(room);

    scorecardOf(room);

    expect(room).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// Part 2: counts after real games, through the room service
// ---------------------------------------------------------------------------

const ROOM_CODE_CHARS = [9, 29, 14, 26, 11, 15]; // K7Q4MR, see roomService.test.ts
const TOKEN_A = "A".repeat(43);
const TOKEN_B = "B".repeat(43);
const TOKEN_C = "C".repeat(43);

function scriptedRandom(values: number[]): (max: number) => number {
  const queue = [...values];
  return (max) => {
    const next = queue.shift();
    if (next === undefined) throw new Error("scripted random source ran out of values");
    if (next >= max) throw new Error(`scripted value ${next} is outside 0..${max - 1}`);
    return next;
  };
}

interface Harness {
  service: RoomService;
  store: RoomStore;
  clock: { t: number };
}

function makeHarness(): Harness {
  const store = createRoomStore();
  const clock = { t: 1_000 };
  const events: RoomEvents = {
    roomChanged: () => undefined,
    opponentLeft: () => undefined,
    opponentDisconnected: () => undefined,
    opponentReconnected: () => undefined,
    roomClosed: () => undefined,
  };
  const tokens = [TOKEN_A, TOKEN_B, TOKEN_C];
  const service = createRoomService({
    store,
    now: () => clock.t,
    // Room 1: six code characters, then the X seat draw (0 gives X to seat A).
    // Room 2: six zeros make the code AAAAAA, which is free.
    randomInt: scriptedRandom([...ROOM_CODE_CHARS, 0, 0, 0, 0, 0, 0, 0]),
    randomToken: () => tokens.shift() ?? "",
    schedule: () => undefined,
    events,
    config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
  });
  return { service, store, clock };
}

// Seat A (Ann) and seat B (Bo) in game 1, already playing. Seat A holds X for the whole room (D1).
// The start delay is skipped, because these tests check the counts, not the start.
function playingRoom(h: Harness): string {
  const created = h.service.createRoom({ name: "Ann", socketId: "sockA" });
  if (!created.ok) throw new Error(`setup failed: ${created.error}`);
  const joined = h.service.joinRoom({ code: created.code, name: "Bo", socketId: "sockB" });
  if (!joined.ok) throw new Error(`setup failed: ${joined.error}`);
  const room = h.store.getRoom(created.code);
  if (room === undefined) throw new Error("setup failed: no room");
  room.phase = "playing";
  h.store.saveRoom(room);
  return created.code;
}

// Plays the given cells in order. Whoever's turn it is makes each move, so the same cell list
// works whichever mark opens the game (A1 alternates the first mark).
function playCells(h: Harness, code: string, cells: number[]): void {
  for (const index of cells) {
    const room = h.store.getRoom(code);
    if (room?.game === undefined || room.game === null) throw new Error("no game in progress");
    const socketId = room.game.turn === "X" ? "sockA" : "sockB";
    const result = h.service.applyMove({ socketId, index });
    if (!result.ok)
      throw new Error(`move ${index} by ${socketId} in ${code} refused: ${result.error}`);
  }
}

// Top row for the mark that opens the game: X wins if X opens, O wins if O opens.
function finishTopRow(h: Harness, code: string): void {
  playCells(h, code, [0, 3, 1, 4, 2]);
}

// Middle row for O. Only valid when X opens: X takes 0, 1, 8 and O takes 3, 4, 5.
function finishMiddleRowForO(h: Harness, code: string): void {
  playCells(h, code, [0, 3, 1, 4, 8, 5]);
}

// Full board with no line for either mark. Still a draw whichever mark opens (the board is
// symmetric under a swap of marks).
function finishDraw(h: Harness, code: string): void {
  playCells(h, code, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
}

// Starts the next game after the countdown. Used between games in one room.
function startNextGame(h: Harness, code: string): void {
  const room = h.store.getRoom(code);
  if (room === undefined) throw new Error("no room");
  h.clock.t = room.nextGameAt ?? h.clock.t;
  h.service.runDueTasks();
}

function score(h: Harness, code: string) {
  const room = h.store.getRoom(code);
  if (room === undefined) throw new Error("no room");
  return scorecardOf(room);
}

describe("wins are counted per seat (FR-35, A7)", () => {
  test("a win by X adds one to seat A only", () => {
    const h = makeHarness();
    const code = playingRoom(h);

    finishTopRow(h, code);

    expect(score(h, code)).toMatchObject({ A: { wins: 1 }, B: { wins: 0 } });
  });

  test("a win by O adds one to seat B only", () => {
    const h = makeHarness();
    const code = playingRoom(h);

    finishMiddleRowForO(h, code);

    expect(score(h, code)).toMatchObject({ A: { wins: 0 }, B: { wins: 1 }, draws: 0 });
  });

  test("wins follow the seat, not the mark: each seat keeps its own count across games", () => {
    const h = makeHarness();
    const code = playingRoom(h);
    finishTopRow(h, code); // game 1: X (seat A) wins
    startNextGame(h, code); // game 2: O (seat B) opens
    finishTopRow(h, code); // O wins the same top row

    expect(score(h, code)).toMatchObject({
      A: { name: "Ann", mark: "X", wins: 1 },
      B: { name: "Bo", mark: "O", wins: 1 },
    });
  });
});

describe("draws are counted separately (FR-36, D7)", () => {
  test("a draw adds one to draws and to no seat's wins", () => {
    const h = makeHarness();
    const code = playingRoom(h);

    finishDraw(h, code);

    expect(score(h, code)).toMatchObject({
      A: { wins: 0 },
      B: { wins: 0 },
      draws: 1,
      gamesCompleted: 1,
    });
  });
});

describe("games played counts completed games only (FR-37, FR-38)", () => {
  test("a win, a win by the other seat and a draw count as three games played", () => {
    const h = makeHarness();
    const code = playingRoom(h);

    finishTopRow(h, code); // X wins (seat A)
    startNextGame(h, code);
    finishTopRow(h, code); // O opens and wins (seat B)
    startNextGame(h, code);
    finishDraw(h, code);

    expect(score(h, code)).toMatchObject({
      A: { wins: 1 },
      B: { wins: 1 },
      draws: 1,
      gamesCompleted: 3,
    });
  });

  test("games played equals wins plus draws, and draws are not counted as wins", () => {
    const h = makeHarness();
    const code = playingRoom(h);

    finishTopRow(h, code);
    startNextGame(h, code);
    finishDraw(h, code);

    const card = score(h, code);
    expect(card.gamesCompleted).toBe(card.A.wins + card.B.wins + card.draws);
    expect(card).toMatchObject({ A: { wins: 1 }, B: { wins: 0 }, draws: 1, gamesCompleted: 2 });
  });

  test("a game still in progress is not counted", () => {
    const h = makeHarness();
    const code = playingRoom(h);
    playCells(h, code, [0, 3]);

    expect(score(h, code)).toMatchObject({
      A: { wins: 0 },
      B: { wins: 0 },
      draws: 0,
      gamesCompleted: 0,
    });
  });

  test("a game paused by a disconnect is not counted, and resuming does not count it either", () => {
    const h = makeHarness();
    const code = playingRoom(h);
    playCells(h, code, [0, 3, 1]);

    h.service.handleDisconnect({ socketId: "sockB" });
    expect(score(h, code).gamesCompleted).toBe(0);

    const resumed = h.service.resumeRoom({ code, sessionToken: TOKEN_B, socketId: "sockB2" });
    expect(resumed.ok).toBe(true);
    expect(score(h, code)).toMatchObject({
      draws: 0,
      gamesCompleted: 0,
      A: { wins: 0 },
      B: { wins: 0 },
    });
  });
});

describe("scores persist for the life of the room (FR-40, A13)", () => {
  test("counts from earlier games survive a disconnect and a resume", () => {
    const h = makeHarness();
    const code = playingRoom(h);
    finishTopRow(h, code);
    startNextGame(h, code);
    finishDraw(h, code);
    const before = score(h, code);

    h.service.handleDisconnect({ socketId: "sockB" });
    h.service.resumeRoom({ code, sessionToken: TOKEN_B, socketId: "sockB2" });

    expect(score(h, code)).toEqual(before);
    expect(before).toMatchObject({ A: { wins: 1 }, B: { wins: 0 }, draws: 1, gamesCompleted: 2 });
  });

  test("a new room starts at zero, even when another room has scores", () => {
    const h = makeHarness();
    const first = playingRoom(h);
    finishTopRow(h, first);
    expect(score(h, first).gamesCompleted).toBe(1);

    const created = h.service.createRoom({ name: "Cy", socketId: "sockC" });
    if (!created.ok) throw new Error(`setup failed: ${created.error}`);
    expect(score(h, created.code)).toEqual({
      A: { name: "Cy", mark: null, wins: 0 },
      B: { name: null, mark: null, wins: 0 },
      draws: 0,
      gamesCompleted: 0,
    });
  });
});
