// Browser session storage: the session token, seat and name for a room, and the last display name.
// Keys and lifecycle are from build spec 8.4. Only lib/socket.ts calls the write functions (ADR 0008).
import {
  DisplayNameSchema,
  SeatSchema,
  SessionTokenSchema,
  type Seat,
} from "../../../shared/src/protocol";

export const NAME_STORAGE_KEY = "ttt:name";

const SESSION_KEY_PREFIX = "ttt:session:";

export function sessionStorageKey(code: string): string {
  return `${SESSION_KEY_PREFIX}${code}`;
}

export interface StoredSession {
  sessionToken: string;
  seat: Seat;
  name: string;
}

// Storage can be missing or throw (privacy modes, disabled cookies). The app then works without
// persistence: a refresh simply cannot resume the seat.
function storage(): Storage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    // Quota exceeded or storage disabled: the session is not persisted.
  }
}

function remove(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

// Returns the stored session, or null when there is none or the stored value fails validation.
// An invalid value is removed so it cannot be read again.
export function loadSession(code: string): StoredSession | null {
  const key = sessionStorageKey(code);
  const raw = read(key);
  if (raw === null) return null;
  const session = parseStoredSession(raw);
  if (session === null) remove(key);
  return session;
}

// The code of a room this browser holds a valid session for, or null. Used on page load so a refresh
// returns the player to their seat (build spec 8.4). Keys that fail validation are removed on read.
export function findStoredRoomCode(): string | null {
  const keys: string[] = [];
  try {
    const store = storage();
    for (let i = 0; store !== null && i < store.length; i++) {
      const key = store.key(i);
      if (key !== null && key.startsWith(SESSION_KEY_PREFIX)) keys.push(key);
    }
  } catch {
    return null;
  }
  for (const key of keys) {
    const code = key.slice(SESSION_KEY_PREFIX.length);
    if (loadSession(code) !== null) return code;
  }
  return null;
}

export function saveSession(code: string, session: StoredSession): void {
  write(
    sessionStorageKey(code),
    JSON.stringify({ sessionToken: session.sessionToken, seat: session.seat, name: session.name }),
  );
}

export function clearSession(code: string): void {
  remove(sessionStorageKey(code));
}

// The last display name used, or "" when none is stored.
export function loadName(): string {
  return read(NAME_STORAGE_KEY) ?? "";
}

export function saveName(name: string): void {
  write(NAME_STORAGE_KEY, name);
}

function parseStoredSession(raw: string): StoredSession | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;

  const token = SessionTokenSchema.safeParse(record.sessionToken);
  const seat = SeatSchema.safeParse(record.seat);
  const name = DisplayNameSchema.safeParse(record.name);
  if (!token.success || !seat.success || !name.success) return null;

  return { sessionToken: token.data, seat: seat.data, name: name.data };
}
