// Pins the standard texts to requirements section 9, and checks that every server error code has one.
import { describe, expect, it } from "vitest";
import { ERROR_CODES, type ErrorCode } from "../../../shared/src/protocol";
import { MESSAGES, messageForError } from "./messages";

describe("standard texts (requirements section 9)", () => {
  it("match the exact wording of the table", () => {
    expect(MESSAGES.roomNotFound).toBe("No room found with this code.");
    expect(MESSAGES.roomFull).toBe("This room is full.");
    expect(MESSAGES.nameMissing).toBe("Please enter your name.");
    expect(MESSAGES.nameTooLong).toBe("Name must be 20 characters or fewer.");
    expect(MESSAGES.serverUnavailable).toBe(
      "We could not reach the game server. Please try again.",
    );
    expect(MESSAGES.joinRateLimited).toBe("Too many attempts. Please wait a minute and try again.");
  });
});

describe("messageForError", () => {
  it.each<[ErrorCode, string]>([
    ["ROOM_NOT_FOUND", "No room found with this code."],
    ["INVALID_CODE_FORMAT", "No room found with this code."],
    ["ROOM_FULL", "This room is full."],
    ["INVALID_NAME", "Please enter your name."],
    ["RATE_LIMITED", "Too many attempts. Please wait a minute and try again."],
    ["INTERNAL_ERROR", "We could not reach the game server. Please try again."],
  ])("%s shows its section 9 text", (code, text) => {
    expect(messageForError(code)).toBe(text);
  });

  it("gives every error code a non-empty text", () => {
    for (const code of ERROR_CODES) {
      expect(messageForError(code).length).toBeGreaterThan(0);
    }
  });
});
