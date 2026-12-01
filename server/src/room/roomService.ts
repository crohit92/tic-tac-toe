// Room service: the application layer for room commands. Create and join (build spec 7.1, 7.2;
// FR-02, FR-04 to FR-07; A9, A10, A14, A15; D1). Inactivity: one clock per room and the sweep
// that removes idle rooms (build spec 5.2, 7.7; FR-48, FR-51; D11, ADR 0006).
//
// Rules (module architecture 4.4, ADR 0003, ADR 0007):
// - Clock, randomness and storage are injected. This file never calls Date.now or Math.random.
// - Each method is synchronous: it reads the room, changes it and saves it once. No await.
// - Events go out only after the store has been saved.
import type { ErrorCode, Mark, Room, RoomView, Seat } from "../../../shared/src/protocol";
import { applyMove as applyMoveToBoard, legalMove, nextFirstMark } from "../game/rules";
import { normaliseName } from "../util/names";
import { generateRoomCode, isValidRoomCode } from "../util/roomCode";
import { closeInterval, openInterval, timersView } from "./timers";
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

export interface ResumeInput {
  code: string;
  sessionToken: string;
  socketId: string;
}

export interface DisconnectInput {
  socketId: string;
}

export interface LeaveInput {
  socketId: string;
}

export interface ActivityInput {
  socketId: string;
}

export interface RoomService {
  createRoom(input: CreateRoomInput): Result<{ code: string; seat: "A"; sessionToken: string }>;
  joinRoom(input: JoinRoomInput): Result<{ code: string; seat: Seat; sessionToken: string }>;
  applyMove(input: MoveInput): { ok: true } | { ok: false; error: ErrorCode };
  // room:leave (build spec 7.6; FR-46, FR-47, A5, A6). Frees the caller's seat for good.
  leaveRoom(input: LeaveInput): { ok: true } | { ok: false; error: ErrorCode };
  // The periodic sweep (7.7): removes idle rooms (inactivity removal), then starts the next game in
  // every room whose countdown has ended (7.5). Called by the sweep, which also catches a countdown
  // whose timer did not fire.
  runDueTasks(): void;
  resumeRoom(input: ResumeInput): Result<{ code: string; seat: Seat }>;
  handleDisconnect(input: DisconnectInput): void;
  // room:activity (D11, FR-50): real input on the page for the socket's room. Sets lastActivityAt.
  recordActivity(input: ActivityInput): void;
  // Inactivity sweep (7.7, FR-48, FR-51): removes every room idle for ROOM_INACTIVITY_MS or more.
  removeInactiveRooms(): void;
  // room:state payload for one viewer (6.4, ADR 0005). Undefined when the room is gone or the seat
  // is empty. Never contains a session token.
  viewFor(code: string, seat: Seat): RoomView | undefined;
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

    // Set before the save, so the stored room carries nextGameAt.
    if (room.phase === "starting") beginFirstGameDelay(room, timestamp);

    room.lastActivityAt = timestamp;
    store.saveRoom(room);
    store.saveSession(sessionToken, { code, seat });
    sockets.set(input.socketId, { code, seat });
    events.roomChanged(code);

    return { ok: true as const, code, seat, sessionToken };
  }

  // Build spec 7.2 step 5 and OQ-3: after START_DELAY_MS, game 1 moves from "starting" to "playing".
  // nextGameAt carries the end of that delay, so clients can show the start countdown (6.5). A pause
  // during the delay leaves the phase at "paused_disconnect", so resumeRoom starts the delay again
  // when the room returns to "starting".
  function beginFirstGameDelay(room: Room, timestamp: number): void {
    room.nextGameAt = timestamp + deps.config.startDelayMs;
    const code = room.code;
    schedule(() => startFirstGameIfStarting(code), deps.config.startDelayMs);
  }

  // Does nothing unless the room is still "starting". The delay is checked against nextGameAt: a job
  // that runs before the delay has ended (a timer left over from before a pause, or a timer that
  // fired early) waits for the rest of it, so game 1 is never started early and never dropped.
  function startFirstGameIfStarting(code: string): void {
    const room = store.getRoom(code);
    if (room === undefined || room.phase !== "starting" || room.nextGameAt === null) return;
    const remainingMs = room.nextGameAt - now();
    if (remainingMs > 0) {
      schedule(() => startFirstGameIfStarting(code), remainingMs);
      return;
    }

    room.phase = "playing";
    room.nextGameAt = null;
    store.saveRoom(room);
    events.roomChanged(code);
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
    // Removal first, so a room closed for inactivity is not also given a next game.
    removeInactiveRooms();
    for (const room of store.listRooms()) {
      startNextGameIfDue(room.code);
    }
  }

  // A seat's last socket dropped (build spec 7.4, FR-30). The seat keeps its player record, its
  // board and its time ledger. A game in progress is paused until the seat returns (D4): moves are
  // refused with OPPONENT_AWAY, and nothing here ever ends the wait.
  function handleDisconnect(input: DisconnectInput): void {
    const mapping = sockets.get(input.socketId);
    if (mapping === undefined) return;
    sockets.delete(input.socketId);

    const room = store.getRoom(mapping.code);
    if (room === undefined) return;
    const player = room.players[mapping.seat];
    if (player === null) return;
    // Another tab may still hold this seat. Only the last socket counts (7.4 step 3).
    if (seatHasSocket(mapping.code, mapping.seat)) return;

    const timestamp = now();
    room.players[mapping.seat] = closeInterval(player, timestamp);

    if (
      room.phase === "playing" ||
      room.phase === "starting" ||
      room.phase === "game_over_countdown"
    ) {
      room.phaseBeforePause = room.phase;
      room.phase = "paused_disconnect";
      room.pausedFor = mapping.seat;
    }

    // With nobody connected, the 30-minute inactivity period starts now (D11, ADR 0006).
    if (!anySeatConnected(room)) room.lastActivityAt = timestamp;

    store.saveRoom(room);
    events.opponentDisconnected(mapping.code, player.name);
    events.roomChanged(mapping.code);
  }

  // room:leave (build spec 7.6; FR-46, FR-47, A5, A6). The seat is cleared and its token deleted,
  // so the player cannot resume it. A game in progress is abandoned, and the scores are kept (A7).
  // The other player is told. When both seats are empty the room is deleted, so its code is
  // rejected from then on (AC-14). Like the other commands, this saves before it publishes.
  function leaveRoom(input: LeaveInput): { ok: true } | { ok: false; error: ErrorCode } {
    const mapping = sockets.get(input.socketId);
    if (mapping === undefined) return { ok: false, error: "NOT_IN_ROOM" };
    sockets.delete(input.socketId);

    const { code, seat } = mapping;
    const room = store.getRoom(code);
    if (room === undefined) return { ok: false, error: "NOT_IN_ROOM" };

    const player = room.players[seat];
    if (player === null) return { ok: false, error: "NOT_IN_ROOM" };

    // The seat's time ledger goes with the seat, so there is no interval to close here.
    const timestamp = now();
    room.players[seat] = null;
    store.deleteSession(player.sessionToken);
    // Another tab of the same seat must not keep acting for a seat that no longer exists.
    forgetSeatSockets(code, seat);

    if (room.game !== null && room.game.status === "in_progress") {
      room.game.status = "abandoned";
    }

    const otherSeat: Seat = seat === "A" ? "B" : "A";
    const opponent = room.players[otherSeat];

    if (opponent === null) {
      // Both seats are empty: the room goes now (A5, AC-14).
      store.deleteRoom(code);
      events.roomClosed(code, "empty");
      return { ok: true };
    }

    room.phase = "waiting_for_opponent";
    room.phaseBeforePause = null;
    room.pausedFor = null;
    room.nextGameAt = null;
    room.lastActivityAt = timestamp;

    store.saveRoom(room);
    events.opponentLeft(code, player.name);
    events.roomChanged(code);
    return { ok: true };
  }

  // room:resume (build spec 7.4, FR-32, FR-33). The session token alone identifies the seat, so a
  // page reload returns the player to the same seat with the board, scores and timers unchanged.
  function resumeRoom(input: ResumeInput): Result<{ code: string; seat: Seat }> {
    const session = store.getSession(input.sessionToken);
    if (session === undefined || session.code !== input.code) {
      return { ok: false, error: "SESSION_INVALID" };
    }

    const room = store.getRoom(session.code);
    if (room === undefined) return { ok: false, error: "ROOM_NOT_FOUND" };

    const { seat } = session;
    const player = room.players[seat];
    if (player === null || player.sessionToken !== input.sessionToken) {
      return { ok: false, error: "SESSION_INVALID" };
    }

    const timestamp = now();
    const wasAway = !player.connected;
    room.players[seat] = openInterval(player, timestamp);
    // Reopening the page is user activity (FR-50, 7.4 step 3).
    room.lastActivityAt = timestamp;

    if (room.phase === "paused_disconnect") {
      const away = awaySeats(room);
      if (away.length === 0) {
        // Both seats are back: the game continues in the phase it was paused from (7.4 step 4).
        room.phase = room.phaseBeforePause ?? "playing";
        room.phaseBeforePause = null;
        room.pausedFor = null;
        if (room.phase === "starting") beginFirstGameDelay(room, timestamp);
      } else {
        // The other seat is still away, so the room keeps waiting for it (FR-31).
        room.pausedFor = away[0]!;
      }
    }

    store.saveRoom(room);
    sockets.set(input.socketId, { code: session.code, seat });
    if (wasAway) events.opponentReconnected(session.code, player.name);
    events.roomChanged(session.code);

    return { ok: true, code: session.code, seat };
  }

  // True while another socket in this room is mapped to the seat.
  function seatHasSocket(code: string, seat: Seat): boolean {
    for (const mapping of sockets.values()) {
      if (mapping.code === code && mapping.seat === seat) return true;
    }
    return false;
  }

  // Removes every socket mapping for the seat in this room.
  function forgetSeatSockets(code: string, seat: Seat): void {
    for (const [socketId, mapping] of sockets) {
      if (mapping.code === code && mapping.seat === seat) sockets.delete(socketId);
    }
  }

  // room:activity (D11). A socket that is not in a room is ignored. Nothing else changes, so no
  // room event is published.
  function recordActivity(input: ActivityInput): void {
    const mapping = sockets.get(input.socketId);
    if (mapping === undefined) return;

    const room = store.getRoom(mapping.code);
    if (room === undefined) return;

    room.lastActivityAt = now();
    store.saveRoom(room);
  }

  // Sweep (7.7 step 1). A room is removed when now - lastActivityAt >= ROOM_INACTIVITY_MS (D11).
  // Its session tokens and socket mappings go with it, so its code and tokens are refused after
  // removal (FR-49). Each removed room is announced once, after it has been deleted (ADR 0003).
  function removeInactiveRooms(): void {
    const timestamp = now();
    for (const room of store.listRooms()) {
      if (timestamp - room.lastActivityAt < deps.config.roomInactivityMs) continue;

      for (const seat of ["A", "B"] as const) {
        const player = room.players[seat];
        if (player !== null) store.deleteSession(player.sessionToken);
      }
      store.deleteRoom(room.code);
      for (const [socketId, mapping] of sockets) {
        if (mapping.code === room.code) sockets.delete(socketId);
      }

      events.roomClosed(room.code, "inactive");
    }
  }

  // Builds one viewer's RoomView (6.4). Every field is copied by name, so no session token can
  // reach the view, whatever is later added to Player.
  function viewFor(code: string, seat: Seat): RoomView | undefined {
    const room = store.getRoom(code);
    if (room === undefined) return undefined;

    const you = room.players[seat];
    if (you === null) return undefined;

    const otherSeat: Seat = seat === "A" ? "B" : "A";
    const opponent = room.players[otherSeat];
    const pausedSeat = room.pausedFor;
    const pausedPlayer = pausedSeat === null ? null : room.players[pausedSeat];
    const timestamp = now();

    return {
      code: room.code,
      phase: room.phase,
      you: { seat, name: you.name, mark: you.mark },
      opponent:
        opponent === null
          ? null
          : {
              seat: otherSeat,
              name: opponent.name,
              mark: opponent.mark,
              connected: opponent.connected,
            },
      board: room.game?.board ?? null,
      turn: room.game?.turn ?? null,
      gameStatus: room.game?.status ?? null,
      winner: room.game?.winner ?? null,
      winningLine: room.game?.winningLine ?? null,
      scores: scorecardOf(room),
      timers: { ...timersView(room.players, timestamp), serverNow: timestamp },
      nextGameAt: room.nextGameAt,
      pausedFor:
        pausedSeat !== null && pausedPlayer !== null
          ? { seat: pausedSeat, name: pausedPlayer.name }
          : null,
      inactivityDeadline: room.lastActivityAt + deps.config.roomInactivityMs,
    };
  }

  return {
    createRoom,
    joinRoom,
    applyMove,
    runDueTasks,
    resumeRoom,
    handleDisconnect,
    leaveRoom,
    recordActivity,
    removeInactiveRooms,
    viewFor,
  };
}

// The scorecard block of room:state (build spec 7.9; FR-35 to FR-40). Only reads the counts the
// game stored on the room, so the view and the stored counts cannot drift apart. Wins belong to the
// seat (A7). An empty seat shows no name or mark and zero wins. Abandoned and paused games never
// reach a count, because only a finished game (won or draw) changes the room.
export function scorecardOf(room: Room): RoomView["scores"] {
  return {
    A: seatScore(room.players.A),
    B: seatScore(room.players.B),
    draws: room.draws,
    gamesCompleted: room.gamesCompleted,
  };
}

function seatScore(player: Room["players"]["A"]): RoomView["scores"]["A"] {
  return { name: player?.name ?? null, mark: player?.mark ?? null, wins: player?.wins ?? 0 };
}

// Seats that hold a player who is not connected.
function awaySeats(room: Room): Seat[] {
  return (["A", "B"] as const).filter((seat) => {
    const player = room.players[seat];
    return player !== null && !player.connected;
  });
}

function anySeatConnected(room: Room): boolean {
  return (["A", "B"] as const).some((seat) => room.players[seat]?.connected === true);
}

// The seat that holds the given mark (D1: each seat has one mark for the whole room).
function winnerSeat(room: Room, mark: Mark): Seat {
  return room.players.A?.mark === mark ? "A" : "B";
}

function otherMark(mark: Mark): Mark {
  return mark === "X" ? "O" : "X";
}
