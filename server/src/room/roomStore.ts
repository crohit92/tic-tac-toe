// In-memory room and session storage. Sources: build spec 5.1, module architecture 4.3 and 5,
// ADR 0003 (single process, synchronous room commands) and ADR 0007 (storage returns copies).
//
// This is the only module that holds the rooms and sessions Maps. The Maps live inside
// createRoomStore and are never exported, so nothing else can read or write them directly.
// Every value that crosses the boundary is a copy: a caller that changes a room without calling
// saveRoom does not change stored state (module architecture 4.3).
import type { Room, Seat } from "../../../shared/src/protocol";

export interface SessionRef {
  code: string;
  seat: Seat;
}

export interface RoomStore {
  getRoom(code: string): Room | undefined;
  saveRoom(room: Room): void;
  deleteRoom(code: string): void;
  listRooms(): Room[]; // used by sweep
  codeExists(code: string): boolean;
  getSession(token: string): SessionRef | undefined;
  saveSession(token: string, value: SessionRef): void;
  deleteSession(token: string): void;
}

// Plain data only (no functions, class instances or cycles), so structuredClone is a full copy.
function copy<T>(value: T): T {
  return structuredClone(value);
}

export function createRoomStore(): RoomStore {
  const rooms = new Map<string, Room>();
  const sessions = new Map<string, SessionRef>();

  return {
    getRoom(code) {
      const room = rooms.get(code);
      return room === undefined ? undefined : copy(room);
    },
    saveRoom(room) {
      rooms.set(room.code, copy(room));
    },
    deleteRoom(code) {
      rooms.delete(code);
    },
    listRooms() {
      return [...rooms.values()].map(copy);
    },
    codeExists(code) {
      return rooms.has(code);
    },
    getSession(token) {
      const session = sessions.get(token);
      return session === undefined ? undefined : { code: session.code, seat: session.seat };
    },
    saveSession(token, value) {
      sessions.set(token, { code: value.code, seat: value.seat });
    },
    deleteSession(token) {
      sessions.delete(token);
    },
  };
}
