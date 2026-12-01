// Home screen logic (build spec 8.1, requirements FR-01 to FR-07, A9, A10). Pure functions plus two
// submit functions that take the realtime API as an argument, so they can be tested without a socket.
import {
  NAME_MAX_LENGTH,
  ROOM_CODE_PATTERN,
  type CreateRoomAck,
  type ErrorCode,
  type JoinRoomAck,
} from "../../../shared/src/protocol";
import { MESSAGES, messageForError } from "./messages";

export const ROOM_CODE_LENGTH = 6;

// Room codes are typed in uppercase, trimmed and capped at 6 characters (build spec 8.1).
export function normaliseRoomCode(raw: string): string {
  return raw.trim().toUpperCase().slice(0, ROOM_CODE_LENGTH);
}

// Returns the standard message for an invalid display name, or null when the name is valid (A10).
export function nameError(raw: string): string | null {
  const name = raw.trim();
  if (name.length === 0) return MESSAGES.nameMissing;
  if (name.length > NAME_MAX_LENGTH) return MESSAGES.nameTooLong;
  return null;
}

export interface HomeApi {
  createRoom(name: string): Promise<CreateRoomAck>;
  joinRoom(code: string, name: string): Promise<JoinRoomAck>;
}

export type HomeOutcome = { ok: true; code: string } | { ok: false; message: string };

// Any create or join acknowledgement: success carries the room code, failure carries the error code.
type Ack = { ok: true; code: string } | { ok: false; error: ErrorCode };

// Runs one request. A rejected promise (for example a malformed acknowledgement) is shown as
// "server unavailable" rather than escaping to the page.
async function attempt(request: () => Promise<Ack>): Promise<HomeOutcome> {
  try {
    const ack = await request();
    return ack.ok
      ? { ok: true, code: ack.code }
      : { ok: false, message: messageForError(ack.error) };
  } catch {
    return { ok: false, message: MESSAGES.serverUnavailable };
  }
}

export function submitCreate(rawName: string, api: HomeApi): Promise<HomeOutcome> {
  const error = nameError(rawName);
  if (error !== null) return Promise.resolve({ ok: false, message: error });
  const name = rawName.trim();
  return attempt(() => api.createRoom(name));
}

export function submitJoin(rawCode: string, rawName: string, api: HomeApi): Promise<HomeOutcome> {
  const error = nameError(rawName);
  if (error !== null) return Promise.resolve({ ok: false, message: error });
  const code = normaliseRoomCode(rawCode);
  // A code of the wrong shape cannot match any room, so it is reported without a server call.
  if (!ROOM_CODE_PATTERN.test(code)) {
    return Promise.resolve({ ok: false, message: MESSAGES.roomNotFound });
  }
  const name = rawName.trim();
  return attempt(() => api.joinRoom(code, name));
}
