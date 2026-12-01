// Unit tests for auto-restart of the next game (build spec 7.5, 7.7; FR-25 to FR-29; A1; D2; AC-09).
// Time is a variable the test sets, and scheduled jobs are collected and run by hand, so no test
// waits for real time (ENG-13). Each test builds its own store and fakes (ENG-15).
import { describe, expect, test } from "bun:test";
import { createRoomStore, type RoomStore } from "./roomStore";
import { createRoomService, type RoomEvents, type RoomService } from "./roomService";

const ROOM_CODE_CHARS = [9, 29, 14, 26, 11, 15]; // K7Q4MR, see roomService.test.ts
const NEXT_GAME_DELAY_MS = 10_000;
const TOKEN_A = "A".repeat(43);
const TOKEN_B = "B".repeat(43);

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
  roomChanged: string[];
  scheduled: { job: () => void; delayMs: number }[];
  // Runs every job scheduled so far, in order, then forgets them (what a real timer does).
  fireTimers(): void;
}

function makeHarness(): Harness {
  const store = createRoomStore();
  const clock = { t: 1_000 };
  const roomChanged: string[] = [];
  const scheduled: { job: () => void; delayMs: number }[] = [];
  const events: RoomEvents = {
    roomChanged: (code) => roomChanged.push(code),
    opponentLeft: () => undefined,
    opponentDisconnected: () => undefined,
    opponentReconnected: () => undefined,
    roomClosed: () => undefined,
  };
  const tokens = [TOKEN_A, TOKEN_B];
  const service = createRoomService({
    store,
    now: () => clock.t,
    // Six code characters, then the X seat draw: 0 gives X to seat A.
    randomInt: scriptedRandom([...ROOM_CODE_CHARS, 0]),
    randomToken: () => tokens.shift() ?? "",
    schedule: (job, delayMs) => scheduled.push({ job, delayMs }),
    events,
    config: {
      roomInactivityMs: 1_800_000,
      nextGameDelayMs: NEXT_GAME_DELAY_MS,
      startDelayMs: 3_000,
    },
  });
  return {
    service,
    store,
    clock,
    roomChanged,
    scheduled,
    fireTimers() {
      const jobs = scheduled.splice(0, scheduled.length);
      for (const { job } of jobs) job();
    },
  };
}

// Sets up a room with seat A (Ann, X) and seat B (Bo, O), game 1 in progress.
function startedRoom(h: Harness): string {
  const created = h.service.createRoom({ name: "Ann", socketId: "sockA" });
  if (!created.ok) throw new Error(`setup failed: ${created.error}`);
  const joined = h.service.joinRoom({ code: created.code, name: "Bo", socketId: "sockB" });
  if (!joined.ok) throw new Error(`setup failed: ${joined.error}`);
  // Skip the start delay: the countdown and restart rules are what these tests check. The join
  // scheduled the start job, so it is dropped here and never runs.
  h.scheduled.length = 0;
  const room = h.store.getRoom(created.code);
  if (room === undefined) throw new Error("setup failed: no room");
  room.phase = "playing";
  h.store.saveRoom(room);
  return created.code;
}

function play(h: Harness, moves: [string, number][]): void {
  for (const [socketId, index] of moves) {
    const result = h.service.applyMove({ socketId, index });
    if (!result.ok) throw new Error(`move ${index} by ${socketId} refused: ${result.error}`);
  }
}

// Game 1: X (seat A) wins the top row. O (seat B) moves 3 and 4.
function finishGameXWins(h: Harness): void {
  play(h, [
    ["sockA", 0],
    ["sockB", 3],
    ["sockA", 1],
    ["sockB", 4],
    ["sockA", 2],
  ]);
}

// Game where O (seat B) wins the top row. Seat B moves first here (A1).
function finishGameOWins(h: Harness): void {
  play(h, [
    ["sockB", 0],
    ["sockA", 3],
    ["sockB", 1],
    ["sockA", 4],
    ["sockB", 2],
  ]);
}

// A full board with no line, starting with X (seat A). Final board X O X / X O O / O X X.
function finishGameDrawXFirst(h: Harness): void {
  play(h, [
    ["sockA", 0],
    ["sockB", 1],
    ["sockA", 2],
    ["sockB", 4],
    ["sockA", 3],
    ["sockB", 5],
    ["sockA", 7],
    ["sockB", 6],
    ["sockA", 8],
  ]);
}

describe("countdown after a result (FR-25, D2)", () => {
  test("after a win, nextGameAt is now plus NEXT_GAME_DELAY_MS and one restart job is scheduled", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);

    const room = h.store.getRoom(code);
    expect(room?.phase).toBe("game_over_countdown");
    expect(room?.nextGameAt).toBe(1_000 + NEXT_GAME_DELAY_MS);
    expect(h.scheduled.map((s) => s.delayMs)).toEqual([NEXT_GAME_DELAY_MS]);
  });

  test("after a draw, nextGameAt is now plus NEXT_GAME_DELAY_MS", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameDrawXFirst(h);

    expect(h.store.getRoom(code)?.nextGameAt).toBe(1_000 + NEXT_GAME_DELAY_MS);
    expect(h.scheduled.map((s) => s.delayMs)).toEqual([NEXT_GAME_DELAY_MS]);
  });
});

describe("auto-restart when the countdown ends (FR-26, FR-27, 7.5)", () => {
  test("the timer starts game 2 with an empty board, the next index and the countdown cleared", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    h.roomChanged.length = 0;

    h.fireTimers();

    const room = h.store.getRoom(code);
    expect(room?.phase).toBe("playing");
    expect(room?.nextGameAt).toBeNull();
    expect(room?.game).toEqual({
      index: 2,
      board: [null, null, null, null, null, null, null, null, null],
      turn: "O",
      status: "in_progress",
      winner: null,
      winningLine: null,
      firstMark: "O",
    });
    expect(h.roomChanged).toEqual([code]);
  });

  test("the restart keeps the marks and the scores", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    const before = h.store.getRoom(code);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    h.fireTimers();

    const after = h.store.getRoom(code);
    expect(after?.players.A?.mark).toBe(before?.players.A?.mark);
    expect(after?.players.B?.mark).toBe(before?.players.B?.mark);
    expect(after?.players.A?.wins).toBe(1);
    expect(after?.gamesCompleted).toBe(1);
  });

  test("the timer does nothing before the countdown has ended", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS - 1;

    h.fireTimers();

    expect(h.store.getRoom(code)?.phase).toBe("game_over_countdown");
    expect(h.store.getRoom(code)?.game?.index).toBe(1);
  });
});

describe("first move alternates (A1, FR-27, AC-09)", () => {
  test("in game 2 after X won, O (seat B) moves first and X is refused", () => {
    const h = makeHarness();
    startedRoom(h);
    finishGameXWins(h);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    h.fireTimers();

    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({
      ok: false,
      error: "NOT_YOUR_TURN",
    });
    expect(h.service.applyMove({ socketId: "sockB", index: 0 })).toEqual({ ok: true });
  });

  test("the first move alternates again after a draw", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameDrawXFirst(h);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    h.fireTimers();

    expect(h.store.getRoom(code)?.game?.firstMark).toBe("O");
  });

  test("game 3 opens with X again, so the rule alternates game by game", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h); // game 1: X first
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    h.fireTimers();
    finishGameOWins(h); // game 2: O first
    h.clock.t += NEXT_GAME_DELAY_MS;
    h.fireTimers();

    const room = h.store.getRoom(code);
    expect(room?.game?.index).toBe(3);
    expect(room?.game?.firstMark).toBe("X");
    expect(room?.game?.turn).toBe("X");
    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({ ok: true });
  });
});

describe("restart only when both players are connected (FR-29, 7.5)", () => {
  test("with seat B disconnected the due timer does not start the next game", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    setConnected(h, code, "B", false);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;

    h.fireTimers();

    const room = h.store.getRoom(code);
    expect(room?.phase).toBe("game_over_countdown");
    expect(room?.game?.index).toBe(1);
  });

  test("the sweep starts the next game once the player is back, not before", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    setConnected(h, code, "B", false);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    h.service.runDueTasks();
    expect(h.store.getRoom(code)?.phase).toBe("game_over_countdown");

    setConnected(h, code, "B", true);
    h.service.runDueTasks();
    expect(h.store.getRoom(code)?.phase).toBe("playing");
    expect(h.store.getRoom(code)?.game?.index).toBe(2);
  });
});

describe("sweep catches a missed timer (7.5, 7.7)", () => {
  test("runDueTasks restarts a countdown whose timer never fired", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    // No timer is run at all.

    h.service.runDueTasks();

    expect(h.store.getRoom(code)?.phase).toBe("playing");
    expect(h.store.getRoom(code)?.game?.index).toBe(2);
  });

  test("runDueTasks leaves a countdown alone until nextGameAt", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS - 1;

    h.service.runDueTasks();

    expect(h.store.getRoom(code)?.phase).toBe("game_over_countdown");
  });

  test("runDueTasks does not change a room that is playing", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    h.clock.t = 1_000 + 60_000;
    const before = h.store.getRoom(code);
    h.roomChanged.length = 0;

    h.service.runDueTasks();

    expect(h.store.getRoom(code)).toEqual(before);
    expect(h.roomChanged).toEqual([]);
  });

  test("a stale timer from an earlier countdown does nothing to a newer one", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    const staleJob = h.scheduled[0]!.job;
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;
    h.service.runDueTasks(); // the sweep starts game 2 first
    finishGameOWins(h); // game 2 ends at a later time, so a new countdown starts
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS + 2_000;
    const before = h.store.getRoom(code);

    staleJob(); // the first timer fires late

    expect(h.store.getRoom(code)).toEqual(before);
    expect(h.store.getRoom(code)?.phase).toBe("game_over_countdown");
  });

  test("a room that was removed is skipped without error", () => {
    const h = makeHarness();
    const code = startedRoom(h);
    finishGameXWins(h);
    h.store.deleteRoom(code);
    h.clock.t = 1_000 + NEXT_GAME_DELAY_MS;

    expect(() => h.service.runDueTasks()).not.toThrow();
    expect(h.store.getRoom(code)).toBeUndefined();
  });
});

// Marks a seat connected or not, the way a disconnect or reconnect will (7.4).
function setConnected(h: Harness, code: string, seat: "A" | "B", connected: boolean): void {
  const room = h.store.getRoom(code);
  const player = room?.players[seat];
  if (room === undefined || player === null || player === undefined) throw new Error("no player");
  player.connected = connected;
  h.store.saveRoom(room);
}
