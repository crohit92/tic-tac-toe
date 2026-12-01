// Client room state: the latest RoomView from the server, plus a notice when the room is gone.
// Only lib/socket.ts writes this store (ADR 0008, build spec 8.6). Components never import it (ENG-47);
// pages read it through the hooks below.
import { useSyncExternalStore } from "react";
import type { RoomView } from "../../../shared/src/protocol";

// "room_not_found": a resume returned ROOM_NOT_FOUND, so the page shows "This room is no longer available." (FR-49).
// "closed_inactive": room:closed with reason inactive, so the app shows the closed screen (FR-51, build spec 8.1).
export type RoomNotice = "room_not_found" | "closed_inactive" | null;

export interface RoomStoreState {
  readonly view: RoomView | null;
  readonly notice: RoomNotice;
}

let state: RoomStoreState = { view: null, notice: null };
const listeners = new Set<() => void>();

function publish(next: RoomStoreState): void {
  state = next;
  for (const listener of listeners) listener();
}

// Writers: called by lib/socket.ts only.

export function setRoomView(view: RoomView): void {
  publish({ view, notice: null });
}

export function clearRoom(notice: RoomNotice = null): void {
  publish({ view: null, notice });
}

// Readers.

export function getRoomStoreState(): RoomStoreState {
  return state;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRoomState(): RoomView | null {
  return useSyncExternalStore(subscribe, getRoomStoreState).view;
}

export function useRoomNotice(): RoomNotice {
  return useSyncExternalStore(subscribe, getRoomStoreState).notice;
}
