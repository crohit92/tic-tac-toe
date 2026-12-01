import { describe, expect, it } from "bun:test";
import type { CreateRoomAck, JoinRoomAck } from "../../../shared/src/protocol";
import { nameError, normaliseRoomCode, submitCreate, submitJoin, type HomeApi } from "./home";
import { MESSAGES, messageForError } from "./messages";

const TOKEN = "a".repeat(43);

function fakeApi(
  create: CreateRoomAck | Error = { ok: true, code: "ABCDEF", seat: "A", sessionToken: TOKEN },
  join: JoinRoomAck | Error = { ok: true, code: "ABCDEF", seat: "B", sessionToken: TOKEN },
): HomeApi & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    createRoom(name) {
      calls.push(["create", name]);
      return create instanceof Error ? Promise.reject(create) : Promise.resolve(create);
    },
    joinRoom(code, name) {
      calls.push(["join", code, name]);
      return join instanceof Error ? Promise.reject(join) : Promise.resolve(join);
    },
  };
}

describe("room code input (build spec 8.1)", () => {
  it("uppercases and trims the code", () => {
    expect(normaliseRoomCode("  abc12d ")).toBe("ABC12D");
  });

  it("keeps at most six characters", () => {
    expect(normaliseRoomCode("abcdefgh")).toBe("ABCDEF");
  });
});

describe("display name rules (A10)", () => {
  it("accepts a name of 1 to 20 characters after trimming", () => {
    expect(nameError("  Ada  ")).toBeNull();
    expect(nameError("a".repeat(20))).toBeNull();
  });

  it("asks for a name when it is blank", () => {
    expect(nameError("   ")).toBe(MESSAGES.nameMissing);
  });

  it("rejects a name longer than 20 characters", () => {
    expect(nameError("a".repeat(21))).toBe(MESSAGES.nameTooLong);
  });
});

describe("standard error messages (requirements section 9)", () => {
  it("maps room-code errors to the room-not-found text", () => {
    expect(messageForError("ROOM_NOT_FOUND")).toBe("No room found with this code.");
    expect(messageForError("INVALID_CODE_FORMAT")).toBe("No room found with this code.");
  });

  it("maps a full room to the room-full text", () => {
    expect(messageForError("ROOM_FULL")).toBe("This room is full.");
  });

  it("maps rate limiting to the rate-limit text", () => {
    expect(messageForError("RATE_LIMITED")).toBe(
      "Too many attempts. Please wait a minute and try again.",
    );
  });

  it("maps any other code to the server-unavailable text", () => {
    expect(messageForError("INVALID_PAYLOAD")).toBe(
      "We could not reach the game server. Please try again.",
    );
  });
});

describe("submitCreate", () => {
  it("creates a room with the trimmed name and returns its code", async () => {
    const api = fakeApi();
    expect(await submitCreate("  Ada ", api)).toEqual({ ok: true, code: "ABCDEF" });
    expect(api.calls).toEqual([["create", "Ada"]]);
  });

  it("does not call the server when the name is invalid", async () => {
    const api = fakeApi();
    expect(await submitCreate("   ", api)).toEqual({ ok: false, message: MESSAGES.nameMissing });
    expect(api.calls).toEqual([]);
  });

  it("returns the standard message for a server error", async () => {
    const api = fakeApi({ ok: false, error: "INVALID_NAME" });
    expect(await submitCreate("Ada", api)).toEqual({ ok: false, message: MESSAGES.nameMissing });
  });

  it("shows the server-unavailable text when the request fails", async () => {
    const api = fakeApi(new Error("malformed acknowledgement"));
    expect(await submitCreate("Ada", api)).toEqual({
      ok: false,
      message: MESSAGES.serverUnavailable,
    });
  });
});

describe("submitJoin", () => {
  it("joins with the normalised code and trimmed name", async () => {
    const api = fakeApi();
    expect(await submitJoin(" abcdef", "Ada", api)).toEqual({ ok: true, code: "ABCDEF" });
    expect(api.calls).toEqual([["join", "ABCDEF", "Ada"]]);
  });

  it("reports a code of the wrong shape without calling the server", async () => {
    const api = fakeApi();
    expect(await submitJoin("ABC", "Ada", api)).toEqual({
      ok: false,
      message: MESSAGES.roomNotFound,
    });
    expect(await submitJoin("", "Ada", api)).toEqual({
      ok: false,
      message: MESSAGES.roomNotFound,
    });
    expect(api.calls).toEqual([]);
  });

  it("does not call the server when the name is invalid", async () => {
    const api = fakeApi();
    expect(await submitJoin("ABCDEF", "", api)).toEqual({
      ok: false,
      message: MESSAGES.nameMissing,
    });
    expect(api.calls).toEqual([]);
  });

  it("shows the room-not-found text for an unknown room", async () => {
    const api = fakeApi(undefined, { ok: false, error: "ROOM_NOT_FOUND" });
    expect(await submitJoin("ABCDEF", "Ada", api)).toEqual({
      ok: false,
      message: MESSAGES.roomNotFound,
    });
  });

  it("shows the room-full text for a full room", async () => {
    const api = fakeApi(undefined, { ok: false, error: "ROOM_FULL" });
    expect(await submitJoin("ABCDEF", "Ada", api)).toEqual({
      ok: false,
      message: MESSAGES.roomFull,
    });
  });

  it("shows the server-unavailable text when the request fails", async () => {
    const api = fakeApi(undefined, new Error("socket closed"));
    expect(await submitJoin("ABCDEF", "Ada", api)).toEqual({
      ok: false,
      message: MESSAGES.serverUnavailable,
    });
  });
});
