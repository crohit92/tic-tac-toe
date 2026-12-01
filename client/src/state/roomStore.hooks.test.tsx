// The React hooks that read the room store (pages subscribe through these, ADR 0008).
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RoomView } from "../../../shared/src/protocol";
import { clearRoom, setRoomView, useRoomNotice, useRoomState } from "./roomStore";

const view = { code: "ABCDEF" } as unknown as RoomView;

describe("room store hooks", () => {
  beforeEach(() => {
    clearRoom();
  });

  afterEach(() => {
    cleanup();
    clearRoom();
  });

  it("useRoomState returns null, then the view as soon as it is written", () => {
    const { result } = renderHook(() => useRoomState());
    expect(result.current).toBeNull();

    act(() => setRoomView(view));
    expect(result.current).toBe(view);
  });

  it("useRoomNotice returns the notice, and clears it when a view arrives", () => {
    const { result } = renderHook(() => useRoomNotice());
    expect(result.current).toBeNull();

    act(() => clearRoom("closed_inactive"));
    expect(result.current).toBe("closed_inactive");

    act(() => setRoomView(view));
    expect(result.current).toBeNull();
  });
});
