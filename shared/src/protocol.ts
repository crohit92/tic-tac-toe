// Shared wire contract: domain types, event names, error codes, zod schemas.
// Source: docs/02-build-spec-for-ai-agent.md sections 4.1, 6.1 to 6.4; ADR 0005.
// This module is used by both server/ and client/. It must not import from them.
import { z } from "zod";

// ---------------------------------------------------------------------------
// Domain types (build spec 4.1)
// ---------------------------------------------------------------------------

export type Mark = "X" | "O";
export type Seat = "A" | "B";
export type Cell = Mark | null; // board index 0..8, row-major
export type Board = Cell[]; // length 9

export interface Player {
  seat: Seat;
  name: string; // 1..20 chars (A10)
  mark: Mark | null; // null until second player joins (D1)
  sessionToken: string; // secret, never sent to the other player
  connected: boolean;
  connectedSince: number | null; // epoch ms, set while connected (A2)
  timeAccumulatedMs: number; // closed connection intervals (A2)
  wins: number; // seat-level score (A7)
}

export type GameStatus = "in_progress" | "won" | "draw" | "abandoned";

export interface Game {
  index: number; // 1-based game number in this room
  board: Board;
  turn: Mark; // whose move it is
  status: GameStatus;
  winner: Mark | null;
  winningLine: [number, number, number] | null;
  firstMark: Mark; // who opened this game (A1)
}

export type RoomPhase =
  | "waiting_for_opponent" // only seat A present
  | "starting" // both present; start delay (OQ-3)
  | "playing"
  | "game_over_countdown" // 10s before next game (D2)
  | "paused_disconnect"; // a player is away (D4)

export interface Room {
  code: string; // 6 chars (A9)
  createdAt: number;
  lastActivityAt: number; // D11
  phase: RoomPhase;
  phaseBeforePause: RoomPhase | null; // restored on resume (7.4)
  players: { A: Player | null; B: Player | null };
  game: Game | null;
  draws: number; // D7
  gamesCompleted: number; // wins + draws, FR-38
  nextGameAt: number | null; // epoch ms when the countdown ends (FR-25)
  pausedFor: Seat | null; // which seat we are waiting on (FR-31)
}

// Per-viewer view sent in room:state (build spec 6.4). Never contains a session token.
export interface RoomView {
  code: string;
  phase: RoomPhase;
  you: { seat: Seat; name: string; mark: Mark | null };
  opponent: { seat: Seat; name: string; mark: Mark | null; connected: boolean } | null;
  board: Board | null; // null until game 1 starts
  turn: Mark | null;
  gameStatus: GameStatus | null;
  winner: Mark | null;
  winningLine: [number, number, number] | null;
  scores: {
    A: { name: string | null; mark: Mark | null; wins: number };
    B: { name: string | null; mark: Mark | null; wins: number };
    draws: number;
    gamesCompleted: number;
  };
  timers: {
    A: { totalMs: number; running: boolean };
    B: { totalMs: number; running: boolean };
    combinedMs: number; // A + B (A3)
    serverNow: number; // for client clock sync
  };
  nextGameAt: number | null;
  pausedFor: { seat: Seat; name: string } | null;
  inactivityDeadline: number; // epoch ms: lastActivityAt + ROOM_INACTIVITY_MS
}

// ---------------------------------------------------------------------------
// Event names (build spec 6.2 and 6.3). Defined once; never type these strings inline.
// ---------------------------------------------------------------------------

export const CLIENT_EVENT = {
  ROOM_CREATE: "room:create",
  ROOM_JOIN: "room:join",
  ROOM_RESUME: "room:resume",
  GAME_MOVE: "game:move",
  ROOM_LEAVE: "room:leave",
  ROOM_ACTIVITY: "room:activity",
} as const;
export type ClientEvent = (typeof CLIENT_EVENT)[keyof typeof CLIENT_EVENT];

export const SERVER_EVENT = {
  ROOM_STATE: "room:state",
  ROOM_OPPONENT_LEFT: "room:opponent_left",
  ROOM_OPPONENT_DISCONNECTED: "room:opponent_disconnected",
  ROOM_OPPONENT_RECONNECTED: "room:opponent_reconnected",
  ROOM_CLOSED: "room:closed",
} as const;
export type ServerEvent = (typeof SERVER_EVENT)[keyof typeof SERVER_EVENT];

// ---------------------------------------------------------------------------
// Error codes (build spec 6.1 and 6.2). Defined once; every ack error is one of these.
// ---------------------------------------------------------------------------

export const ERROR_CODES = [
  "INVALID_PAYLOAD", // 6.1: any payload that fails validation
  "INVALID_NAME",
  "INVALID_CODE_FORMAT",
  "ROOM_NOT_FOUND",
  "ROOM_FULL",
  "RATE_LIMITED",
  "SESSION_INVALID",
  "NOT_IN_ROOM",
  "NOT_YOUR_TURN",
  "CELL_TAKEN",
  "GAME_NOT_ACTIVE",
  "OPPONENT_AWAY",
  "INTERNAL_ERROR", // any unexpected server failure; the client shows the server-unavailable text (req. 9)
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export const ErrorCodeSchema = z.enum(ERROR_CODES);

// ---------------------------------------------------------------------------
// Field rules
// ---------------------------------------------------------------------------

export const NAME_MAX_LENGTH = 20; // A10
export const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/; // A9: 6 chars, 32-char alphabet
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes, base64url, no padding
export const BOARD_SIZE = 9;

// Display name after trimming: 1 to 20 characters (A10).
export const DisplayNameSchema = z.string().trim().min(1).max(NAME_MAX_LENGTH);
export const RoomCodeSchema = z.string().regex(ROOM_CODE_PATTERN);
export const SessionTokenSchema = z.string().regex(SESSION_TOKEN_PATTERN);
export const BoardIndexSchema = z
  .number()
  .int()
  .min(0)
  .max(BOARD_SIZE - 1);

export const MarkSchema = z.enum(["X", "O"]);
export const SeatSchema = z.enum(["A", "B"]);
export const RoomPhaseSchema = z.enum([
  "waiting_for_opponent",
  "starting",
  "playing",
  "game_over_countdown",
  "paused_disconnect",
]);

// ---------------------------------------------------------------------------
// Client to server payloads (build spec 6.2). Every object is strict: extra fields are rejected.
// ---------------------------------------------------------------------------

export const CreateRoomPayloadSchema = z.strictObject({
  name: DisplayNameSchema,
});

export const JoinRoomPayloadSchema = z.strictObject({
  code: RoomCodeSchema,
  name: DisplayNameSchema,
});

export const ResumeRoomPayloadSchema = z.strictObject({
  code: RoomCodeSchema,
  sessionToken: SessionTokenSchema,
});

export const MovePayloadSchema = z.strictObject({
  index: BoardIndexSchema,
});

export const EmptyPayloadSchema = z.strictObject({});

// ---------------------------------------------------------------------------
// Acknowledgements (build spec 6.2). Each ack is { ok: true, ... } or { ok: false, error }.
// The error list per event is exactly the spec's list, plus INVALID_PAYLOAD (6.1).
// ---------------------------------------------------------------------------

// Every error ack may also carry INTERNAL_ERROR, which the server sends for any unexpected failure.
function errorAckSchema(codes: readonly ErrorCode[]) {
  return z.strictObject({
    ok: z.literal(false),
    error: z.enum(codes.concat("INTERNAL_ERROR") as [ErrorCode, ...ErrorCode[]]),
  });
}

export const CreateRoomAckSchema = z.discriminatedUnion("ok", [
  z.strictObject({
    ok: z.literal(true),
    code: RoomCodeSchema,
    seat: z.literal("A"),
    sessionToken: SessionTokenSchema,
  }),
  errorAckSchema(["INVALID_PAYLOAD", "INVALID_NAME"]),
]);

export const JoinRoomAckSchema = z.discriminatedUnion("ok", [
  z.strictObject({
    ok: z.literal(true),
    code: RoomCodeSchema,
    seat: SeatSchema,
    sessionToken: SessionTokenSchema,
  }),
  errorAckSchema([
    "INVALID_PAYLOAD",
    "INVALID_NAME",
    "INVALID_CODE_FORMAT",
    "ROOM_NOT_FOUND",
    "ROOM_FULL",
    "RATE_LIMITED",
  ]),
]);

export const ResumeRoomAckSchema = z.discriminatedUnion("ok", [
  z.strictObject({
    ok: z.literal(true),
    code: RoomCodeSchema,
    seat: SeatSchema,
  }),
  errorAckSchema(["INVALID_PAYLOAD", "SESSION_INVALID", "ROOM_NOT_FOUND", "RATE_LIMITED"]),
]);

export const MoveAckSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true) }),
  errorAckSchema([
    "INVALID_PAYLOAD",
    "NOT_IN_ROOM",
    "NOT_YOUR_TURN",
    "CELL_TAKEN",
    "GAME_NOT_ACTIVE",
    "OPPONENT_AWAY",
    "RATE_LIMITED",
  ]),
]);

export const LeaveRoomAckSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true) }),
  errorAckSchema(["INVALID_PAYLOAD", "NOT_IN_ROOM"]),
]);

// ---------------------------------------------------------------------------
// Client event registry: payload and ack schema for each client-to-server event.
// room:activity has no acknowledgement (6.2), so its ack is null.
// ---------------------------------------------------------------------------

export const clientEventSchemas = {
  [CLIENT_EVENT.ROOM_CREATE]: { payload: CreateRoomPayloadSchema, ack: CreateRoomAckSchema },
  [CLIENT_EVENT.ROOM_JOIN]: { payload: JoinRoomPayloadSchema, ack: JoinRoomAckSchema },
  [CLIENT_EVENT.ROOM_RESUME]: { payload: ResumeRoomPayloadSchema, ack: ResumeRoomAckSchema },
  [CLIENT_EVENT.GAME_MOVE]: { payload: MovePayloadSchema, ack: MoveAckSchema },
  [CLIENT_EVENT.ROOM_LEAVE]: { payload: EmptyPayloadSchema, ack: LeaveRoomAckSchema },
  [CLIENT_EVENT.ROOM_ACTIVITY]: { payload: EmptyPayloadSchema, ack: null },
} as const;

// ---------------------------------------------------------------------------
// Server to client payloads (build spec 6.3)
// ---------------------------------------------------------------------------

export const OpponentNamePayloadSchema = z.strictObject({
  name: DisplayNameSchema,
});

export const RoomClosedPayloadSchema = z.strictObject({
  reason: z.enum(["inactive", "empty"]),
});

// room:state carries a RoomView (type above) and is not schema-validated in this module.
export const serverEventSchemas = {
  [SERVER_EVENT.ROOM_OPPONENT_LEFT]: OpponentNamePayloadSchema,
  [SERVER_EVENT.ROOM_OPPONENT_DISCONNECTED]: OpponentNamePayloadSchema,
  [SERVER_EVENT.ROOM_OPPONENT_RECONNECTED]: OpponentNamePayloadSchema,
  [SERVER_EVENT.ROOM_CLOSED]: RoomClosedPayloadSchema,
} as const;

// ---------------------------------------------------------------------------
// Inferred payload and ack types, for code that wants them by name.
// ---------------------------------------------------------------------------

export type CreateRoomPayload = z.infer<typeof CreateRoomPayloadSchema>;
export type JoinRoomPayload = z.infer<typeof JoinRoomPayloadSchema>;
export type ResumeRoomPayload = z.infer<typeof ResumeRoomPayloadSchema>;
export type MovePayload = z.infer<typeof MovePayloadSchema>;
export type CreateRoomAck = z.infer<typeof CreateRoomAckSchema>;
export type JoinRoomAck = z.infer<typeof JoinRoomAckSchema>;
export type ResumeRoomAck = z.infer<typeof ResumeRoomAckSchema>;
export type MoveAck = z.infer<typeof MoveAckSchema>;
export type LeaveRoomAck = z.infer<typeof LeaveRoomAckSchema>;
