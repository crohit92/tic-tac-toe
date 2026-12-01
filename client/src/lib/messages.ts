// Standard user-facing messages (requirements section 9) and the mapping from server error codes to them.
import type { ErrorCode } from "../../../shared/src/protocol";

export const MESSAGES = {
  roomNotFound: "No room found with this code.",
  roomFull: "This room is full.",
  nameMissing: "Please enter your name.",
  nameTooLong: "Name must be 20 characters or fewer.",
  serverUnavailable: "We could not reach the game server. Please try again.",
  joinRateLimited: "Too many attempts. Please wait a minute and try again.",
} as const;

// Every error code a home-screen action can receive. Codes that only the room screen produces
// (moves, leave) fall back to the server-unavailable text, so the mapping is total.
export function messageForError(error: ErrorCode): string {
  switch (error) {
    case "ROOM_NOT_FOUND":
    case "INVALID_CODE_FORMAT":
      return MESSAGES.roomNotFound;
    case "ROOM_FULL":
      return MESSAGES.roomFull;
    case "INVALID_NAME":
      return MESSAGES.nameMissing;
    case "RATE_LIMITED":
      return MESSAGES.joinRateLimited;
    case "INTERNAL_ERROR":
    default:
      return MESSAGES.serverUnavailable;
  }
}
