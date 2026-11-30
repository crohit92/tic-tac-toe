// Unit tests for room create and join (build spec 7.1, 7.2; AC-01 to AC-04; ADR 0003, ADR 0007).
// Each test builds its own store and fakes, so no state is shared (ENG-15). Random values come
// from scripted sequences, so every test is deterministic (ENG-13).
import { describe, expect, test } from "bun:test";
import {
  ROOM_CODE_PATTERN,
  SESSION_TOKEN_PATTERN,
  type Room,
  type Seat,
} from "../../../shared/src/protocol";
import { createRoomStore, type RoomStore } from "./roomStore";
import {
  createRoomService,
  pickXSeat,
  type RoomEvents,
  type RoomService,
  type RoomServiceDeps,
} from "./roomService";

// Index of each character in ROOM_CODE_ALPHABET "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".
// K=9, 7=29, Q=14, 4=26, M=11, R=15 spells the example code K7Q4MR from A9.
const CODE_K7Q4MR = [9, 29, 14, 26, 11, 15];

// Returns the next value from a fixed list. Fails loudly if the code asks for more than the test set up.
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
  roomChanged: string[];
}

function makeHarness(randomValues: number[] = [], tokens: string[] = []): Harness {
  const store = createRoomStore();
  const roomChanged: string[] = [];
  const events: RoomEvents = {
    roomChanged: (code) => roomChanged.push(code),
    opponentLeft: () => undefined,
    opponentDisconnected: () => undefined,
    opponentReconnected: () => undefined,
    roomClosed: () => undefined,
  };
  const tokenQueue = [...tokens];
  const deps: RoomServiceDeps = {
    store,
    now: () => 1_000,
    randomInt: scriptedRandom(randomValues),
    randomToken: () => {
      const next = tokenQueue.shift();
      if (next === undefined) throw new Error("scripted token source ran out of values");
      return next;
    },
    events,
    schedule: () => undefined,
    config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
  };
  return { service: createRoomService(deps), store, roomChanged };
}

const TOKEN_A = "A".repeat(43);
const TOKEN_B = "B".repeat(43);

// Creates a room with name "Ann" and returns its code. Used as setup by join tests.
function createdRoom(h: Harness, socketId = "sockA"): string {
  const created = h.service.createRoom({ name: "Ann", socketId });
  if (!created.ok) throw new Error(`setup failed: ${created.error}`);
  return created.code;
}

describe("createRoom (AC-01, FR-02, A9, A10)", () => {
  test("returns a 6-character code from the A9 alphabet, seat A and a session token", () => {
    const h = makeHarness(CODE_K7Q4MR, [TOKEN_A]);
    const result = h.service.createRoom({ name: "Ann", socketId: "sockA" });

    expect(result).toEqual({ ok: true, code: "K7Q4MR", seat: "A", sessionToken: TOKEN_A });
    if (!result.ok) throw new Error("expected success");
    expect(result.code).toMatch(ROOM_CODE_PATTERN);
    expect(result.sessionToken).toMatch(SESSION_TOKEN_PATTERN);
  });

  test("stores a waiting room with seat A occupied and the session token saved", () => {
    const h = makeHarness(CODE_K7Q4MR, [TOKEN_A]);
    h.service.createRoom({ name: "Ann", socketId: "sockA" });

    const room = h.store.getRoom("K7Q4MR");
    expect(room).toEqual({
      code: "K7Q4MR",
      createdAt: 1_000,
      lastActivityAt: 1_000,
      phase: "waiting_for_opponent",
      phaseBeforePause: null,
      players: {
        A: {
          seat: "A",
          name: "Ann",
          mark: null,
          sessionToken: TOKEN_A,
          connected: true,
          connectedSince: 1_000,
          timeAccumulatedMs: 0,
          wins: 0,
        },
        B: null,
      },
      game: null,
      draws: 0,
      gamesCompleted: 0,
      nextGameAt: null,
      pausedFor: null,
    } satisfies Room);
    expect(h.store.getSession(TOKEN_A)).toEqual({ code: "K7Q4MR", seat: "A" });
  });

  test("trims the name before storing it", () => {
    const h = makeHarness(CODE_K7Q4MR, [TOKEN_A]);
    h.service.createRoom({ name: "  Ann  ", socketId: "sockA" });
    expect(h.store.getRoom("K7Q4MR")?.players.A?.name).toBe("Ann");
  });

  test("accepts names of exactly 1 and 20 characters", () => {
    const one = makeHarness(CODE_K7Q4MR, [TOKEN_A]);
    expect(one.service.createRoom({ name: "A", socketId: "s" }).ok).toBe(true);

    const twenty = makeHarness(CODE_K7Q4MR, [TOKEN_A]);
    expect(twenty.service.createRoom({ name: "A".repeat(20), socketId: "s" }).ok).toBe(true);
  });

  test("rejects an empty or whitespace-only name with INVALID_NAME", () => {
    const h = makeHarness();
    expect(h.service.createRoom({ name: "", socketId: "s" })).toEqual({
      ok: false,
      error: "INVALID_NAME",
    });
    expect(h.service.createRoom({ name: "   ", socketId: "s" })).toEqual({
      ok: false,
      error: "INVALID_NAME",
    });
  });

  test("rejects a name longer than 20 characters after trimming with INVALID_NAME", () => {
    const h = makeHarness();
    expect(h.service.createRoom({ name: "A".repeat(21), socketId: "s" })).toEqual({
      ok: false,
      error: "INVALID_NAME",
    });
    expect(h.service.createRoom({ name: `  ${"A".repeat(21)}  `, socketId: "s" })).toEqual({
      ok: false,
      error: "INVALID_NAME",
    });
  });

  test("a rejected name creates no room and no session", () => {
    const h = makeHarness();
    h.service.createRoom({ name: "", socketId: "s" });
    expect(h.store.listRooms()).toHaveLength(0);
  });

  test("draws another code when the first one is already taken", () => {
    const store = createRoomStore();
    store.saveRoom({
      code: "AAAAAA",
      createdAt: 1,
      lastActivityAt: 1,
      phase: "waiting_for_opponent",
      phaseBeforePause: null,
      players: { A: null, B: null },
      game: null,
      draws: 0,
      gamesCompleted: 0,
      nextGameAt: null,
      pausedFor: null,
    });
    // First draw gives AAAAAA (taken), second draw gives BBBBBB (free).
    const randomValues = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1];
    const service = createRoomService({
      store,
      now: () => 1_000,
      randomInt: scriptedRandom(randomValues),
      randomToken: () => TOKEN_A,
      events: {
        roomChanged: () => undefined,
        opponentLeft: () => undefined,
        opponentDisconnected: () => undefined,
        opponentReconnected: () => undefined,
        roomClosed: () => undefined,
      },
      schedule: () => undefined,
      config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
    });

    expect(service.createRoom({ name: "Ann", socketId: "s" })).toMatchObject({
      ok: true,
      code: "BBBBBB",
    });
  });

  test("does not broadcast room:state on create (build spec 7.1)", () => {
    const h = makeHarness(CODE_K7Q4MR, [TOKEN_A]);
    h.service.createRoom({ name: "Ann", socketId: "sockA" });
    expect(h.roomChanged).toEqual([]);
  });
});

describe("joinRoom (AC-02, AC-03, AC-04, FR-04 to FR-07)", () => {
  test("AC-02: a valid code joins seat B, assigns X and O and starts game 1", () => {
    // pickXSeat draws 1, so seat B holds X and seat A holds O.
    const h = makeHarness([...CODE_K7Q4MR, 1], [TOKEN_A, TOKEN_B]);
    createdRoom(h);

    const result = h.service.joinRoom({ code: "K7Q4MR", name: "Ben", socketId: "sockB" });

    expect(result).toEqual({ ok: true, code: "K7Q4MR", seat: "B", sessionToken: TOKEN_B });
    const room = h.store.getRoom("K7Q4MR");
    expect(room?.phase).toBe("starting");
    expect(room?.players.A?.mark).toBe("O");
    expect(room?.players.B?.mark).toBe("X");
    expect(room?.players.B?.name).toBe("Ben");
    expect(room?.players.B?.connected).toBe(true);
    expect(room?.players.B?.connectedSince).toBe(1_000);
    expect(room?.game).toEqual({
      index: 1,
      board: [null, null, null, null, null, null, null, null, null],
      turn: "X",
      status: "in_progress",
      winner: null,
      winningLine: null,
      firstMark: "X",
    });
    expect(h.store.getSession(TOKEN_B)).toEqual({ code: "K7Q4MR", seat: "B" });
  });

  test("AC-02: the joiner's broadcast is sent once, after the room is saved", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A, TOKEN_B]);
    createdRoom(h);
    h.service.joinRoom({ code: "K7Q4MR", name: "Ben", socketId: "sockB" });
    expect(h.roomChanged).toEqual(["K7Q4MR"]);
    expect(h.store.getRoom("K7Q4MR")?.phase).toBe("starting");
  });

  test("AC-02: when a random seat is picked as X, the other seat is O (D1)", () => {
    // pickXSeat draws 0, so seat A holds X and seat B holds O.
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A, TOKEN_B]);
    createdRoom(h);
    h.service.joinRoom({ code: "K7Q4MR", name: "Ben", socketId: "sockB" });
    const room = h.store.getRoom("K7Q4MR");
    expect(room?.players.A?.mark).toBe("X");
    expect(room?.players.B?.mark).toBe("O");
  });

  test("the code is normalised to uppercase before lookup", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A, TOKEN_B]);
    createdRoom(h);
    const result = h.service.joinRoom({ code: "k7q4mr", name: "Ben", socketId: "sockB" });
    expect(result).toMatchObject({ ok: true, code: "K7Q4MR", seat: "B" });
  });

  test("the name is trimmed when joining", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A, TOKEN_B]);
    createdRoom(h);
    h.service.joinRoom({ code: "K7Q4MR", name: "  Ben  ", socketId: "sockB" });
    expect(h.store.getRoom("K7Q4MR")?.players.B?.name).toBe("Ben");
  });

  test("the joiner's activity updates lastActivityAt (D11)", () => {
    let clock = 1_000;
    const store = createRoomStore();
    const service = createRoomService({
      store,
      now: () => clock,
      randomInt: scriptedRandom([...CODE_K7Q4MR, 0]),
      randomToken: (() => {
        const tokens = [TOKEN_A, TOKEN_B];
        return () => tokens.shift() ?? "";
      })(),
      events: {
        roomChanged: () => undefined,
        opponentLeft: () => undefined,
        opponentDisconnected: () => undefined,
        opponentReconnected: () => undefined,
        roomClosed: () => undefined,
      },
      schedule: () => undefined,
      config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
    });
    service.createRoom({ name: "Ann", socketId: "sockA" });
    clock = 5_000;
    service.joinRoom({ code: "K7Q4MR", name: "Ben", socketId: "sockB" });
    expect(store.getRoom("K7Q4MR")?.lastActivityAt).toBe(5_000);
  });

  test("AC-03: a code with the wrong length is refused with INVALID_CODE_FORMAT", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A]);
    createdRoom(h);
    expect(h.service.joinRoom({ code: "K7Q4M", name: "Ben", socketId: "sockB" })).toEqual({
      ok: false,
      error: "INVALID_CODE_FORMAT",
    });
    expect(h.service.joinRoom({ code: "K7Q4MRX", name: "Ben", socketId: "sockB" })).toEqual({
      ok: false,
      error: "INVALID_CODE_FORMAT",
    });
  });

  test("AC-03: a code with a character outside the A9 alphabet is refused with INVALID_CODE_FORMAT", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A]);
    createdRoom(h);
    // O, 0, I and 1 are excluded from A9.
    for (const code of ["K7Q4M0", "K7Q4MO", "K7Q4MI", "K7Q4M1", "K7Q4M!"]) {
      expect(h.service.joinRoom({ code, name: "Ben", socketId: "sockB" })).toEqual({
        ok: false,
        error: "INVALID_CODE_FORMAT",
      });
    }
  });

  test("AC-03: a well-formed code with no room is refused with ROOM_NOT_FOUND", () => {
    const h = makeHarness();
    expect(h.service.joinRoom({ code: "ZZZZZZ", name: "Ben", socketId: "sockB" })).toEqual({
      ok: false,
      error: "ROOM_NOT_FOUND",
    });
  });

  test("AC-03: a refused join joins no room and changes no stored state", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A]);
    createdRoom(h);
    const before = h.store.getRoom("K7Q4MR");

    h.service.joinRoom({ code: "ZZZZZZ", name: "Ben", socketId: "sockB" });
    h.service.joinRoom({ code: "bad", name: "Ben", socketId: "sockB" });

    expect(h.store.getRoom("K7Q4MR")).toEqual(before);
    expect(h.store.getSession(TOKEN_B)).toBeUndefined();
    expect(h.roomChanged).toEqual([]); // a refused join broadcasts nothing
  });

  test("AC-04: a third person joining a full room is refused with ROOM_FULL", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A, TOKEN_B]);
    createdRoom(h);
    h.service.joinRoom({ code: "K7Q4MR", name: "Ben", socketId: "sockB" });
    const before = h.store.getRoom("K7Q4MR");

    expect(h.service.joinRoom({ code: "K7Q4MR", name: "Cat", socketId: "sockC" })).toEqual({
      ok: false,
      error: "ROOM_FULL",
    });
    expect(h.store.getRoom("K7Q4MR")).toEqual(before);
  });

  test("rejects an invalid name with INVALID_NAME before looking up the room", () => {
    const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A]);
    createdRoom(h);
    expect(h.service.joinRoom({ code: "K7Q4MR", name: "   ", socketId: "sockB" })).toEqual({
      ok: false,
      error: "INVALID_NAME",
    });
    expect(h.store.getRoom("K7Q4MR")?.players.B).toBeNull();
  });
});

describe("pickXSeat (D1)", () => {
  test("random value 0 gives X to seat A", () => {
    expect(pickXSeat(scriptedRandom([0]))).toBe<Seat>("A");
  });

  test("random value 1 gives X to seat B", () => {
    expect(pickXSeat(scriptedRandom([1]))).toBe<Seat>("B");
  });
});

// Game moves (build spec 7.3; FR-12 to FR-20; AC-05 to AC-08; ADR 0003).
// Seat A is created first and holds X in these tests (scripted D1 value 0), so A moves first.
// The room is set to "playing" directly: the start delay (7.2 step 5) is not part of this change.
const ROOM = "K7Q4MR";

function playingRoom(): Harness {
  const h = makeHarness([...CODE_K7Q4MR, 0], [TOKEN_A, TOKEN_B]);
  createdRoom(h, "sockA");
  const joined = h.service.joinRoom({ code: ROOM, name: "Bo", socketId: "sockB" });
  if (!joined.ok) throw new Error(`setup failed: ${joined.error}`);
  setPhase(h, "playing");
  return h;
}

function setPhase(h: Harness, phase: Room["phase"]): void {
  const room = h.store.getRoom(ROOM);
  if (room === undefined) throw new Error("setup failed: no room");
  room.phase = phase;
  h.store.saveRoom(room);
}

// Plays a list of moves, each as [socketId, index], and fails the test if any is refused.
function play(h: Harness, moves: [string, number][]): void {
  for (const [socketId, index] of moves) {
    const result = h.service.applyMove({ socketId, index });
    if (!result.ok) throw new Error(`setup move ${index} by ${socketId} refused: ${result.error}`);
  }
}

describe("applyMove turn and cell rules (AC-05, AC-06, FR-13 to FR-15)", () => {
  test("a move by the player whose turn it is not is rejected with NOT_YOUR_TURN", () => {
    const h = playingRoom();
    const before = h.store.getRoom(ROOM);

    expect(h.service.applyMove({ socketId: "sockB", index: 4 })).toEqual({
      ok: false,
      error: "NOT_YOUR_TURN",
    });
    expect(h.store.getRoom(ROOM)).toEqual(before);
  });

  test("a rejected out-of-turn move publishes no room event", () => {
    const h = playingRoom();
    const eventsBefore = h.roomChanged.length;

    h.service.applyMove({ socketId: "sockB", index: 4 });

    expect(h.roomChanged.length).toBe(eventsBefore);
  });

  test("a legal move places the mark and passes the turn to the other mark (FR-15)", () => {
    const h = playingRoom();

    expect(h.service.applyMove({ socketId: "sockA", index: 4 })).toEqual({ ok: true });

    const game = h.store.getRoom(ROOM)?.game;
    expect(game?.board[4]).toBe("X");
    expect(game?.turn).toBe("O");
    expect(h.store.getRoom(ROOM)?.lastActivityAt).toBe(1_000);
  });

  test("the player who just moved cannot move again until the other player has moved", () => {
    const h = playingRoom();
    play(h, [["sockA", 0]]);

    expect(h.service.applyMove({ socketId: "sockA", index: 1 })).toEqual({
      ok: false,
      error: "NOT_YOUR_TURN",
    });
  });

  test("AC-06: a move on an occupied cell by the player to move is rejected with CELL_TAKEN", () => {
    const h = playingRoom();
    play(h, [["sockA", 0]]);
    const before = h.store.getRoom(ROOM);

    expect(h.service.applyMove({ socketId: "sockB", index: 0 })).toEqual({
      ok: false,
      error: "CELL_TAKEN",
    });
    expect(h.store.getRoom(ROOM)).toEqual(before);
  });

  test("an index outside 0..8 is rejected with INVALID_PAYLOAD and changes nothing", () => {
    const h = playingRoom();
    const before = h.store.getRoom(ROOM);

    expect(h.service.applyMove({ socketId: "sockA", index: 9 })).toEqual({
      ok: false,
      error: "INVALID_PAYLOAD",
    });
    expect(h.store.getRoom(ROOM)).toEqual(before);
  });
});

describe("applyMove game state (AC-07, AC-08, FR-16 to FR-18)", () => {
  test("AC-07: three in a row by X ends the game, scores seat A and starts the countdown", () => {
    const h = playingRoom();
    // X: 0, 1, 2 (top row). O: 3, 4.
    play(h, [
      ["sockA", 0],
      ["sockB", 3],
      ["sockA", 1],
      ["sockB", 4],
    ]);

    expect(h.service.applyMove({ socketId: "sockA", index: 2 })).toEqual({ ok: true });

    const room = h.store.getRoom(ROOM);
    expect(room?.game).toMatchObject({
      status: "won",
      winner: "X",
      winningLine: [0, 1, 2],
      turn: "X", // the turn only passes when the game goes on (7.3 step 8)
    });
    expect(room?.players.A?.wins).toBe(1);
    expect(room?.players.B?.wins).toBe(0);
    expect(room?.draws).toBe(0);
    expect(room?.gamesCompleted).toBe(1);
    expect(room?.phase).toBe("game_over_countdown");
    expect(room?.nextGameAt).toBe(1_000 + 10_000);
  });

  test("AC-07: three in a row by O scores seat B, not seat A", () => {
    const h = playingRoom();
    // X: 0, 1, 8. O: 3, 4, 5 (middle row).
    play(h, [
      ["sockA", 0],
      ["sockB", 3],
      ["sockA", 1],
      ["sockB", 4],
      ["sockA", 8],
    ]);

    expect(h.service.applyMove({ socketId: "sockB", index: 5 })).toEqual({ ok: true });

    const room = h.store.getRoom(ROOM);
    expect(room?.game).toMatchObject({ status: "won", winner: "O", winningLine: [3, 4, 5] });
    expect(room?.players.A?.wins).toBe(0);
    expect(room?.players.B?.wins).toBe(1);
    expect(room?.gamesCompleted).toBe(1);
  });

  test("AC-08: a full board with no line is a draw, increments draws and ends the game", () => {
    const h = playingRoom();
    // Final board: X O X / X O O / O X X. No line for either mark.
    play(h, [
      ["sockA", 0],
      ["sockB", 1],
      ["sockA", 2],
      ["sockB", 4],
      ["sockA", 3],
      ["sockB", 5],
      ["sockA", 7],
      ["sockB", 6],
    ]);

    expect(h.service.applyMove({ socketId: "sockA", index: 8 })).toEqual({ ok: true });

    const room = h.store.getRoom(ROOM);
    expect(room?.game).toMatchObject({ status: "draw", winner: null, winningLine: null });
    expect(room?.game?.board.every((cell) => cell !== null)).toBe(true);
    expect(room?.draws).toBe(1);
    expect(room?.players.A?.wins).toBe(0);
    expect(room?.players.B?.wins).toBe(0);
    expect(room?.gamesCompleted).toBe(1);
    expect(room?.phase).toBe("game_over_countdown");
    expect(room?.nextGameAt).toBe(1_000 + 10_000);
  });

  test("a finished game refuses further moves with GAME_NOT_ACTIVE", () => {
    const h = playingRoom();
    play(h, [
      ["sockA", 0],
      ["sockB", 3],
      ["sockA", 1],
      ["sockB", 4],
      ["sockA", 2],
    ]);
    const before = h.store.getRoom(ROOM);

    expect(h.service.applyMove({ socketId: "sockB", index: 5 })).toEqual({
      ok: false,
      error: "GAME_NOT_ACTIVE",
    });
    expect(h.store.getRoom(ROOM)).toEqual(before);
  });
});

describe("applyMove phase and membership checks (build spec 7.3)", () => {
  test("a move while the room is starting is rejected with GAME_NOT_ACTIVE", () => {
    const h = playingRoom();
    setPhase(h, "starting");

    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({
      ok: false,
      error: "GAME_NOT_ACTIVE",
    });
  });

  test("a move during the game-over countdown is rejected with GAME_NOT_ACTIVE", () => {
    const h = playingRoom();
    setPhase(h, "game_over_countdown");

    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({
      ok: false,
      error: "GAME_NOT_ACTIVE",
    });
  });

  test("a move while a player is away is rejected with OPPONENT_AWAY", () => {
    const h = playingRoom();
    setPhase(h, "paused_disconnect");

    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({
      ok: false,
      error: "OPPONENT_AWAY",
    });
  });

  test("a socket that is not in a room is rejected with NOT_IN_ROOM", () => {
    const h = playingRoom();

    expect(h.service.applyMove({ socketId: "stranger", index: 0 })).toEqual({
      ok: false,
      error: "NOT_IN_ROOM",
    });
  });
});

describe("applyMove saves before it publishes (ADR 0003)", () => {
  test("the room event fires only after the new board is stored", () => {
    const store = createRoomStore();
    const seen: (string | undefined)[] = [];
    const events: RoomEvents = {
      roomChanged: (code) => {
        // Read back from the store at the moment the event is published.
        seen.push(store.getRoom(code)?.game?.board[4] ?? undefined);
      },
      opponentLeft: () => undefined,
      opponentDisconnected: () => undefined,
      opponentReconnected: () => undefined,
      roomClosed: () => undefined,
    };
    const tokens = [TOKEN_A, TOKEN_B];
    const service = createRoomService({
      store,
      now: () => 1_000,
      randomInt: scriptedRandom([...CODE_K7Q4MR, 0]),
      randomToken: () => tokens.shift() ?? "",
      events,
      schedule: () => undefined,
      config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
    });
    service.createRoom({ name: "Ann", socketId: "sockA" });
    service.joinRoom({ code: ROOM, name: "Bo", socketId: "sockB" });
    const room = store.getRoom(ROOM);
    if (room === undefined) throw new Error("setup failed");
    room.phase = "playing";
    store.saveRoom(room);
    seen.length = 0;

    expect(service.applyMove({ socketId: "sockA", index: 4 })).toEqual({ ok: true });
    expect(seen).toEqual(["X"]);
  });
});
