import { beforeEach, describe, expect, it } from "bun:test";
import type { RoomView } from "../../../shared/src/protocol";
import { clearRoom, getRoomStoreState, setRoomView } from "./roomStore";

const view = { code: "ABCDEF" } as unknown as RoomView;

describe("room store", () => {
  beforeEach(() => {
    clearRoom();
  });

  it("starts with no view and no notice", () => {
    expect(getRoomStoreState()).toEqual({ view: null, notice: null });
  });

  it("holds the latest view", () => {
    setRoomView(view);
    expect(getRoomStoreState().view).toBe(view);
  });

  it("keeps a room_not_found notice until a new view arrives", () => {
    clearRoom("room_not_found");
    expect(getRoomStoreState()).toEqual({ view: null, notice: "room_not_found" });

    setRoomView(view);
    expect(getRoomStoreState()).toEqual({ view, notice: null });
  });

  it("clearRoom drops the view", () => {
    setRoomView(view);
    clearRoom();
    expect(getRoomStoreState().view).toBeNull();
  });
});
