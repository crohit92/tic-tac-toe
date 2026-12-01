import { describe, expect, test } from "bun:test";
import {
  CLIENT_EVENT,
  CreateRoomAckSchema,
  CreateRoomPayloadSchema,
  ERROR_CODES,
  type ErrorCode,
  ErrorCodeSchema,
  JoinRoomAckSchema,
  JoinRoomPayloadSchema,
  LeaveRoomAckSchema,
  MarkSchema,
  MoveAckSchema,
  MovePayloadSchema,
  OpponentNamePayloadSchema,
  ResumeRoomAckSchema,
  ResumeRoomPayloadSchema,
  RoomClosedPayloadSchema,
  RoomPhaseSchema,
  SERVER_EVENT,
  SeatSchema,
  clientEventSchemas,
  serverEventSchemas,
} from "./protocol";

const CODE = "ABCD23";
const TOKEN = "a".repeat(43); // 32 random bytes in base64url is 43 characters

describe("create room payload", () => {
  test("accepts a name of 1 to 20 characters", () => {
    expect(CreateRoomPayloadSchema.safeParse({ name: "R" }).success).toBe(true);
    expect(CreateRoomPayloadSchema.safeParse({ name: "a".repeat(20) }).success).toBe(true);
  });

  test("trims surrounding spaces before checking length", () => {
    const parsed = CreateRoomPayloadSchema.parse({ name: "  Rohit  " });
    expect(parsed.name).toBe("Rohit");
  });

  test("rejects an empty or whitespace-only name", () => {
    expect(CreateRoomPayloadSchema.safeParse({ name: "" }).success).toBe(false);
    expect(CreateRoomPayloadSchema.safeParse({ name: "   " }).success).toBe(false);
  });

  test("rejects a name longer than 20 characters", () => {
    expect(CreateRoomPayloadSchema.safeParse({ name: "a".repeat(21) }).success).toBe(false);
  });

  test("rejects a missing or non-string name", () => {
    expect(CreateRoomPayloadSchema.safeParse({}).success).toBe(false);
    expect(CreateRoomPayloadSchema.safeParse({ name: 42 }).success).toBe(false);
  });

  test("rejects extra fields", () => {
    expect(CreateRoomPayloadSchema.safeParse({ name: "Ana", extra: true }).success).toBe(false);
  });
});

describe("join room payload", () => {
  test("accepts a valid code and name", () => {
    expect(JoinRoomPayloadSchema.safeParse({ code: CODE, name: "Ben" }).success).toBe(true);
  });

  test("rejects a code with the wrong length", () => {
    expect(JoinRoomPayloadSchema.safeParse({ code: "ABCD2", name: "Ben" }).success).toBe(false);
    expect(JoinRoomPayloadSchema.safeParse({ code: "ABCD234", name: "Ben" }).success).toBe(false);
  });

  test("rejects lower-case codes and characters outside the alphabet", () => {
    expect(JoinRoomPayloadSchema.safeParse({ code: "abcd23", name: "Ben" }).success).toBe(false);
    // I, O, 0 and 1 are not in the A9 alphabet.
    expect(JoinRoomPayloadSchema.safeParse({ code: "ABCDI2", name: "Ben" }).success).toBe(false);
    expect(JoinRoomPayloadSchema.safeParse({ code: "ABCD02", name: "Ben" }).success).toBe(false);
  });

  test("rejects an invalid name", () => {
    expect(JoinRoomPayloadSchema.safeParse({ code: CODE, name: "" }).success).toBe(false);
  });

  test("rejects extra fields", () => {
    expect(
      JoinRoomPayloadSchema.safeParse({ code: CODE, name: "Ben", sessionToken: TOKEN }).success,
    ).toBe(false);
  });
});

describe("resume room payload", () => {
  test("accepts a valid code and 43-character token", () => {
    expect(ResumeRoomPayloadSchema.safeParse({ code: CODE, sessionToken: TOKEN }).success).toBe(
      true,
    );
  });

  test("rejects a token of the wrong length or with invalid characters", () => {
    expect(
      ResumeRoomPayloadSchema.safeParse({ code: CODE, sessionToken: "a".repeat(42) }).success,
    ).toBe(false);
    expect(
      ResumeRoomPayloadSchema.safeParse({ code: CODE, sessionToken: `${"a".repeat(42)}+` }).success,
    ).toBe(false);
  });

  test("rejects extra fields", () => {
    expect(
      ResumeRoomPayloadSchema.safeParse({ code: CODE, sessionToken: TOKEN, name: "Ana" }).success,
    ).toBe(false);
  });
});

describe("move payload", () => {
  test("accepts board indexes 0 to 8", () => {
    for (let index = 0; index <= 8; index++) {
      expect(MovePayloadSchema.safeParse({ index }).success).toBe(true);
    }
  });

  test("rejects indexes outside 0 to 8 and non-integers", () => {
    for (const index of [-1, 9, 1.5, Number.NaN, "4"]) {
      expect(MovePayloadSchema.safeParse({ index }).success).toBe(false);
    }
  });

  test("rejects a missing index and extra fields", () => {
    expect(MovePayloadSchema.safeParse({}).success).toBe(false);
    expect(MovePayloadSchema.safeParse({ index: 4, cell: "X" }).success).toBe(false);
  });
});

describe("event registry", () => {
  test("every client event has a payload schema and a documented ack", () => {
    const events = Object.values(CLIENT_EVENT).sort();
    expect(Object.keys(clientEventSchemas).sort()).toEqual(events);
    expect(clientEventSchemas[CLIENT_EVENT.ROOM_ACTIVITY].ack).toBeNull();
    expect(clientEventSchemas[CLIENT_EVENT.ROOM_LEAVE].payload.safeParse({}).success).toBe(true);
    expect(clientEventSchemas[CLIENT_EVENT.ROOM_LEAVE].payload.safeParse({ x: 1 }).success).toBe(
      false,
    );
  });

  test("event names match build spec 6.2 and 6.3", () => {
    expect(Object.values(CLIENT_EVENT).sort()).toEqual([
      "game:move",
      "room:activity",
      "room:create",
      "room:join",
      "room:leave",
      "room:resume",
    ]);
    expect(Object.values(SERVER_EVENT).sort()).toEqual([
      "room:closed",
      "room:opponent_disconnected",
      "room:opponent_left",
      "room:opponent_reconnected",
      "room:state",
    ]);
    expect(Object.keys(serverEventSchemas)).toHaveLength(4);
  });
});

describe("acknowledgements", () => {
  test("create ack accepts success and rejects INVALID_NAME-only errors for other codes", () => {
    expect(
      CreateRoomAckSchema.safeParse({ ok: true, code: CODE, seat: "A", sessionToken: TOKEN })
        .success,
    ).toBe(true);
    expect(CreateRoomAckSchema.safeParse({ ok: false, error: "INVALID_NAME" }).success).toBe(true);
    expect(CreateRoomAckSchema.safeParse({ ok: false, error: "ROOM_FULL" }).success).toBe(false);
  });

  test("create ack rejects seat B and extra fields on success", () => {
    expect(
      CreateRoomAckSchema.safeParse({ ok: true, code: CODE, seat: "B", sessionToken: TOKEN })
        .success,
    ).toBe(false);
    expect(
      CreateRoomAckSchema.safeParse({
        ok: true,
        code: CODE,
        seat: "A",
        sessionToken: TOKEN,
        name: "Ana",
      }).success,
    ).toBe(false);
  });

  test("join ack accepts ROOM_FULL and rejects SESSION_INVALID", () => {
    expect(JoinRoomAckSchema.safeParse({ ok: false, error: "ROOM_FULL" }).success).toBe(true);
    expect(JoinRoomAckSchema.safeParse({ ok: false, error: "SESSION_INVALID" }).success).toBe(
      false,
    );
    expect(
      JoinRoomAckSchema.safeParse({ ok: true, code: CODE, seat: "B", sessionToken: TOKEN }).success,
    ).toBe(true);
  });

  test("resume ack success omits the session token and rejects it if present", () => {
    expect(ResumeRoomAckSchema.safeParse({ ok: true, code: CODE, seat: "A" }).success).toBe(true);
    expect(
      ResumeRoomAckSchema.safeParse({ ok: true, code: CODE, seat: "A", sessionToken: TOKEN })
        .success,
    ).toBe(false);
    expect(ResumeRoomAckSchema.safeParse({ ok: false, error: "SESSION_INVALID" }).success).toBe(
      true,
    );
  });

  test("move ack accepts CELL_TAKEN and rejects INVALID_NAME", () => {
    expect(MoveAckSchema.safeParse({ ok: true }).success).toBe(true);
    expect(MoveAckSchema.safeParse({ ok: false, error: "CELL_TAKEN" }).success).toBe(true);
    expect(MoveAckSchema.safeParse({ ok: false, error: "INVALID_NAME" }).success).toBe(false);
    expect(MoveAckSchema.safeParse({ ok: true, board: [] }).success).toBe(false);
  });

  test("leave ack accepts NOT_IN_ROOM only as an error", () => {
    expect(LeaveRoomAckSchema.safeParse({ ok: true }).success).toBe(true);
    expect(LeaveRoomAckSchema.safeParse({ ok: false, error: "NOT_IN_ROOM" }).success).toBe(true);
    expect(LeaveRoomAckSchema.safeParse({ ok: false, error: "CELL_TAKEN" }).success).toBe(false);
  });

  test("every acknowledgement accepts INVALID_PAYLOAD from build spec 6.1", () => {
    for (const ack of [
      CreateRoomAckSchema,
      JoinRoomAckSchema,
      ResumeRoomAckSchema,
      MoveAckSchema,
      LeaveRoomAckSchema,
    ]) {
      expect(ack.safeParse({ ok: false, error: "INVALID_PAYLOAD" }).success).toBe(true);
    }
  });
});

describe("error codes", () => {
  test("are unique and include every code from build spec 6.1 and 6.2", () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
    const expected: ErrorCode[] = [
      "CELL_TAKEN",
      "GAME_NOT_ACTIVE",
      "INVALID_CODE_FORMAT",
      "INVALID_NAME",
      "INTERNAL_ERROR",
      "INVALID_PAYLOAD",
      "NOT_IN_ROOM",
      "NOT_YOUR_TURN",
      "OPPONENT_AWAY",
      "RATE_LIMITED",
      "ROOM_FULL",
      "ROOM_NOT_FOUND",
      "SESSION_INVALID",
    ];
    expect([...ERROR_CODES].sort()).toEqual(expected.sort());
  });

  test("the schema accepts defined codes and rejects anything else", () => {
    expect(ErrorCodeSchema.safeParse("ROOM_FULL").success).toBe(true);
    expect(ErrorCodeSchema.safeParse("room_full").success).toBe(false);
    expect(ErrorCodeSchema.safeParse("UNKNOWN").success).toBe(false);
  });
});

describe("domain enums", () => {
  test("marks, seats and phases match the build spec", () => {
    expect(MarkSchema.safeParse("X").success).toBe(true);
    expect(MarkSchema.safeParse("Z").success).toBe(false);
    expect(SeatSchema.safeParse("B").success).toBe(true);
    expect(SeatSchema.safeParse("C").success).toBe(false);
    for (const phase of [
      "waiting_for_opponent",
      "starting",
      "playing",
      "game_over_countdown",
      "paused_disconnect",
    ]) {
      expect(RoomPhaseSchema.safeParse(phase).success).toBe(true);
    }
    expect(RoomPhaseSchema.safeParse("finished").success).toBe(false);
  });
});

describe("server payloads", () => {
  test("opponent notices carry a name and nothing else", () => {
    expect(OpponentNamePayloadSchema.safeParse({ name: "Ben" }).success).toBe(true);
    expect(OpponentNamePayloadSchema.safeParse({ name: "Ben", sessionToken: TOKEN }).success).toBe(
      false,
    );
  });

  test("room:closed accepts only inactive or empty", () => {
    expect(RoomClosedPayloadSchema.safeParse({ reason: "inactive" }).success).toBe(true);
    expect(RoomClosedPayloadSchema.safeParse({ reason: "empty" }).success).toBe(true);
    expect(RoomClosedPayloadSchema.safeParse({ reason: "deleted" }).success).toBe(false);
  });
});
