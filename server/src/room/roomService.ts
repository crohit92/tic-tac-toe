// Room service: the application layer for room commands. This change covers create and join
// (build spec 7.1, 7.2; FR-02, FR-04 to FR-07; A9, A10, A14, A15; D1).
//
// Rules (module architecture 4.4, ADR 0003, ADR 0007):
// - Clock, randomness and storage are injected. This file never calls Date.now or Math.random.
// - Each method is synchronous: it reads the room, changes it and saves it once. No await.
// - Events go out only after the store has been saved.
import type { ErrorCode, Mark, Room, Seat } from "../../../shared/src/protocol";
import { applyMove as applyMoveToBoard, legalMove, nextFirstMark } from "../game/rules";
import { normaliseName } from "../util/names";
import { generateRoomCode, isValidRoomCode } from "../util/roomCode";
import type { RoomStore } from "./roomStore";

// A command outcome. Success carries the fields of the ack (build spec 6.2); failure carries one
// error code from the shared ERROR_CODES list.
export type Result<T extends object> = ({ ok: true } & T) | { ok: false; error: ErrorCode };

export interface RoomEvents {
  roomChanged(code: string): void;
  opponentLeft(code: string, name: string): void;
  opponentDisconnected(code: string, name: string): void;
  opponentReconnected(code: string, name: string): void;
  roomClosed(code: string, reason: "inactive" | "empty"): void;
}

export interface RoomServiceConfig {
  roomInactivityMs: number;
  nextGameDelayMs: number;
  startDelayMs: number;
}

export interface RoomServiceDeps {
  store: RoomStore;
  now: () => number; // injected clock
  randomInt: (max: number) => number; // injected random source: returns 0 .. max - 1
  randomToken: () => string; // 32 random bytes, base64url
  // Runs `job` once after `delayMs`. The composition root passes a real timer; tests pass a fake.
  schedule: (job: () => void, delayMs: number) => void;
  events: RoomEvents;
  config: RoomServiceConfig;
}

export interface CreateRoomInput {
  name: string;
  socketId: string;
}

export interface JoinRoomInput {
  code: string;
  name: string;
  socketId: string;
}

export interface MoveInput {
  socketId: string;
  index: number;
}

export interface RoomService {
  createRoom(input: CreateRoomInput): Result<{ code: string; seat: "A"; sessionToken: string }>;
  joinRoom(input: JoinRoomInput): Result<{ code: string; seat: Seat; sessionToken: string }>;
  applyMove(input: MoveInput): { ok: true } | { ok: false; error: ErrorCode };
  // Starts the next game in every room whose countdown has ended (build spec 7.5, 7.7). Called by
  // the sweep, which also catches a countdown whose timer did not fire.
  runDueTasks(): void;
}

// Upper bound on code draws. With a working random source a free code is found almost at once,
// so hitting the bound means the random source is broken. Failing loudly is better than looping.
const MAX_CODE_ATTEMPTS = 100;

// D1: a random seat holds X. randomInt(2) returns 0 or 1, so 0 picks seat A.
export function pickXSeat(randomInt: (max: number) => number): Seat {
  return randomInt(2) === 0 ? "A" : "B";
}

export function createRoomService(deps: RoomServiceDeps): RoomService {
  const { store, now, randomInt, randomToken, schedule, events } = deps;

  // socketId -> the room and seat this socket occupies (kept here, not in the store).
  const sockets = new Map<string, { code: string; seat: Seat }>();

  function allocateCode(): string {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      const code = generateRoomCode(randomInt);
      if (!store.codeExists(code)) return code;
    }
    throw new Error("Could not allocate a free room code");
  }

  function createRoom(input: CreateRoomInput): ReturnType<RoomService["createRoom"]> {
    const name = normaliseName(input.name);
    if (!name.ok) return name;

    const code = allocateCode();
    const timestamp = now();
    const sessionToken = randomToken();

    const room: Room = {
      code,
      createdAt: timestamp,
      lastActivityAt: timestamp,
      phase: "waiting_for_opponent",
      phaseBeforePause: null,
      players: {
        A: {
          seat: "A",
          name: name.name,
          mark: null,
          sessionToken,
          connected: true,
          connectedSince: timestamp,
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
    };

    store.saveRoom(room);
    store.saveSession(sessionToken, { code, seat: "A" });
    sockets.set(input.socketId, { code, seat: "A" });

    return { ok: true, code, seat: "A", sessionToken };
  }

  function freeSeat(room: Room): Seat | null {
    if (room.players.A === null) return "A";
    if (room.players.B === null) return "B";
    return null;
  }

  function joinRoom(input: JoinRoomInput): ReturnType<RoomService["joinRoom"]> {
    const name = normaliseName(input.name);
    if (!name.ok) return name;

    const code = input.code.toUpperCase();
    if (!isValidRoomCode(code))
      return { ok: false as const, error: "INVALID_CODE_FORMAT" as const };

    const room = store.getRoom(code);
    if (room === undefined) return { ok: false as const, error: "ROOM_NOT_FOUND" as const };

    const seat = freeSeat(room);
    if (seat === null) return { ok: false as const, error: "ROOM_FULL" as const };

    const timestamp = now();
    const sessionToken = randomToken();

    room.players[seat] = {
      seat,
      name: name.name,
      mark: null,
      sessionToken,
      connected: true,
      connectedSince: timestamp,
      timeAccumulatedMs: 0,
      wins: 0,
    };

    // The second player has arrived: assign marks and open game 1 (D1, 7.2 step 5).
    if (
      room.players.A !== null &&
      room.players.B !== null &&
      room.phase === "waiting_for_opponent"
    ) {
      const xSeat = pickXSeat(randomInt);
      const oSeat: Seat = xSeat === "A" ? "B" : "A";
      const xMark: Mark = "X";
      const oMark: Mark = "O";
      room.players[xSeat]!.mark = xMark;
      room.players[oSeat]!.mark = oMark;
      room.game = {
        index: 1,
        board: [null, null, null, null, null, null, null, null, null],
        turn: "X",
        status: "in_progress",
        winner: null,
        winningLine: null,
        firstMark: "X",
      };
      room.phase = "starting";
    }

    room.lastActivityAt = timestamp;
    store.saveRoom(room);
    store.saveSession(sessionToken, { code, seat });
    sockets.set(input.socketId, { code, seat });
    events.roomChanged(code);

    return { ok: true as const, code, seat, sessionToken };
  }

  // game:move (build spec 7.3; FR-12 to FR-20; AC-05 to AC-08). Runs as one synchronous unit:
  // load, check, change, save, then publish (ADR 0003).
  function applyMove(input: MoveInput): { ok: true } | { ok: false; error: ErrorCode } {
    const mapping = sockets.get(input.socketId);
    if (mapping === undefined) return { ok: false, error: "NOT_IN_ROOM" };

    const room = store.getRoom(mapping.code);
    if (room === undefined) return { ok: false, error: "NOT_IN_ROOM" };

    const player = room.players[mapping.seat];
    if (player === null || player.mark === null) return { ok: false, error: "NOT_IN_ROOM" };

    if (room.phase === "paused_disconnect") return { ok: false, error: "OPPONENT_AWAY" };
    if (room.phase !== "playing" || room.game === null) {
      return { ok: false, error: "GAME_NOT_ACTIVE" };
    }

    const game = room.game;
    const error = legalMove(
      { board: game.board, turn: game.turn, status: game.status },
      input.index,
      player.mark,
    );
    if (error !== null) return { ok: false, error };

    const timestamp = now();
    const result = applyMoveToBoard(game.board, input.index, player.mark);
    game.board = result.board;
    room.lastActivityAt = timestamp;

    if (result.winner !== null || result.draw) {
      // The game is over (FR-16, FR-17). Record the result on the room, then pause for the
      // countdown before the next game (FR-25, D2). The countdown timer itself is set by the
      // next-game logic (7.5).
      if (result.winner !== null) {
        game.status = "won";
        game.winner = result.winner;
        game.winningLine = result.winningLine;
        const winningSeat = winnerSeat(room, result.winner);
        room.players[winningSeat]!.wins += 1;
      } else {
        game.status = "draw";
        room.draws += 1;
      }
      room.gamesCompleted += 1;
      room.phase = "game_over_countdown";
      room.nextGameAt = timestamp + deps.config.nextGameDelayMs;
    } else {
      game.turn = otherMark(player.mark);
    }

    store.saveRoom(room);
    events.roomChanged(room.code);

    if (room.phase === "game_over_countdown") {
      // The timer is the fast path (7.5). The sweep is the backstop if it never fires.
      const code = room.code;
      schedule(() => startNextGameIfDue(code), deps.config.nextGameDelayMs);
    }
    return { ok: true };
  }

  // Auto-restart (build spec 7.5; FR-25 to FR-29; A1; AC-09). Does nothing unless the room is still
  // in its countdown, the countdown has ended, and both players are connected (FR-29). A timer
  // from an earlier game finds nextGameAt in the future and does nothing.
  function startNextGameIfDue(code: string): void {
    const room = store.getRoom(code);
    if (room === undefined) return;
    if (room.phase !== "game_over_countdown" || room.game === null) return;
    if (room.nextGameAt === null || room.nextGameAt > now()) return;

    const { A, B } = room.players;
    if (A === null || B === null || !A.connected || !B.connected) return;

    const previous = room.game;
    // A1: the first move alternates. Draws alternate too.
    const firstMark = nextFirstMark(previous.firstMark);
    room.game = {
      index: previous.index + 1,
      board: [null, null, null, null, null, null, null, null, null],
      turn: firstMark,
      status: "in_progress",
      winner: null,
      winningLine: null,
      firstMark,
    };
    room.phase = "playing";
    room.nextGameAt = null;

    store.saveRoom(room);
    events.roomChanged(code);
  }

  function runDueTasks(): void {
    for (const room of store.listRooms()) {
      startNextGameIfDue(room.code);
    }
  }

  return { createRoom, joinRoom, applyMove, runDueTasks };
}

// The seat that holds the given mark (D1: each seat has one mark for the whole room).
function winnerSeat(room: Room, mark: Mark): Seat {
  return room.players.A?.mark === mark ? "A" : "B";
}

function otherMark(mark: Mark): Mark {
  return mark === "X" ? "O" : "X";
}
