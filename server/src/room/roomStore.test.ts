// Unit tests for the in-memory room store (build spec 5.1, module architecture 4.3, ADR 0007).
// Each test creates its own store, so no state is shared (ENG-15).
import { describe, expect, test } from "bun:test";
import type { Room } from "../../../shared/src/protocol";
import { createRoomStore, type SessionRef } from "./roomStore";

function makeRoom(code: string, overrides: Partial<Room> = {}): Room {
  return {
    code,
    createdAt: 1_000,
    lastActivityAt: 1_000,
    phase: "waiting_for_opponent",
    phaseBeforePause: null,
    players: {
      A: {
        seat: "A",
        name: "Ann",
        mark: null,
        sessionToken: "tokenA",
        connected: true,
        connectedSince: 1_000,
        timeAccumulatedMs: 0,
        wins: 0,
      },
      B: null,
    },
    game: null,
    draws: 0,
    gamesCompleted: 0,
    nextGameAt: null,
    pausedFor: null,
    ...overrides,
  };
}

describe("roomStore: save and get", () => {
  test("getRoom returns undefined for an unknown code", () => {
    const store = createRoomStore();
    expect(store.getRoom("ABCDEF")).toBeUndefined();
  });

  test("getRoom returns the saved room", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));
    expect(store.getRoom("ABCDEF")).toEqual(makeRoom("ABCDEF"));
  });

  test("saveRoom replaces an existing room with the same code", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));
    store.saveRoom(makeRoom("ABCDEF", { phase: "starting", draws: 2 }));
    expect(store.getRoom("ABCDEF")?.phase).toBe("starting");
    expect(store.getRoom("ABCDEF")?.draws).toBe(2);
    expect(store.listRooms()).toHaveLength(1);
  });
});

describe("roomStore: copies", () => {
  test("changing a room returned by getRoom does not alter stored state", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));

    const fetched = store.getRoom("ABCDEF");
    if (fetched === undefined) throw new Error("expected room");
    fetched.phase = "playing";
    fetched.players.A!.name = "Changed";
    fetched.game = {
      index: 1,
      board: [null, null, null, null, null, null, null, null, null],
      turn: "X",
      status: "in_progress",
      winner: null,
      winningLine: null,
      firstMark: "X",
    };

    expect(store.getRoom("ABCDEF")).toEqual(makeRoom("ABCDEF"));
  });

  test("changing the object passed to saveRoom after saving does not alter stored state", () => {
    const store = createRoomStore();
    const room = makeRoom("ABCDEF");
    store.saveRoom(room);

    room.phase = "playing";
    room.players.A!.wins = 5;

    expect(store.getRoom("ABCDEF")).toEqual(makeRoom("ABCDEF"));
  });

  test("getRoom returns a new object on each call", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));
    expect(store.getRoom("ABCDEF")).not.toBe(store.getRoom("ABCDEF"));
  });

  test("listRooms returns copies; changing them does not alter stored state", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));

    const listed = store.listRooms();
    listed[0]!.phase = "playing";
    listed.push(makeRoom("ZZZZZZ"));

    expect(store.listRooms()).toEqual([makeRoom("ABCDEF")]);
    expect(store.getRoom("ABCDEF")?.phase).toBe("waiting_for_opponent");
  });
});

describe("roomStore: delete", () => {
  test("deleteRoom removes the room", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));
    store.deleteRoom("ABCDEF");
    expect(store.getRoom("ABCDEF")).toBeUndefined();
    expect(store.codeExists("ABCDEF")).toBe(false);
    expect(store.listRooms()).toEqual([]);
  });

  test("deleteRoom leaves other rooms in place", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));
    store.saveRoom(makeRoom("ZZZZZZ"));
    store.deleteRoom("ABCDEF");
    expect(store.listRooms().map((r) => r.code)).toEqual(["ZZZZZZ"]);
  });

  test("deleteRoom on an unknown code does nothing", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));
    expect(() => store.deleteRoom("NOPE23")).not.toThrow();
    expect(store.codeExists("ABCDEF")).toBe(true);
  });
});

describe("roomStore: listRooms", () => {
  test("returns an empty list when no rooms are stored", () => {
    expect(createRoomStore().listRooms()).toEqual([]);
  });

  test("returns every saved room", () => {
    const store = createRoomStore();
    store.saveRoom(makeRoom("ABCDEF"));
    store.saveRoom(makeRoom("ZZZZZZ"));
    expect(
      store
        .listRooms()
        .map((r) => r.code)
        .sort(),
    ).toEqual(["ABCDEF", "ZZZZZZ"]);
  });
});

describe("roomStore: code exists", () => {
  test("is false for an unknown code, true after save, false after delete", () => {
    const store = createRoomStore();
    expect(store.codeExists("ABCDEF")).toBe(false);
    store.saveRoom(makeRoom("ABCDEF"));
    expect(store.codeExists("ABCDEF")).toBe(true);
    store.deleteRoom("ABCDEF");
    expect(store.codeExists("ABCDEF")).toBe(false);
  });
});

describe("roomStore: sessions", () => {
  test("getSession returns undefined for an unknown token", () => {
    expect(createRoomStore().getSession("unknown")).toBeUndefined();
  });

  test("saveSession then getSession returns the code and seat", () => {
    const store = createRoomStore();
    store.saveSession("tokenA", { code: "ABCDEF", seat: "A" });
    expect(store.getSession("tokenA")).toEqual({ code: "ABCDEF", seat: "A" });
  });

  test("saveSession overwrites the entry for the same token", () => {
    const store = createRoomStore();
    store.saveSession("tokenA", { code: "ABCDEF", seat: "A" });
    store.saveSession("tokenA", { code: "ZZZZZZ", seat: "B" });
    expect(store.getSession("tokenA")).toEqual({ code: "ZZZZZZ", seat: "B" });
  });

  test("getSession returns a copy; changing it does not alter stored state", () => {
    const store = createRoomStore();
    store.saveSession("tokenA", { code: "ABCDEF", seat: "A" });

    const session = store.getSession("tokenA");
    if (session === undefined) throw new Error("expected session");
    session.seat = "B";

    expect(store.getSession("tokenA")).toEqual({ code: "ABCDEF", seat: "A" });
  });

  test("changing the value passed to saveSession does not alter stored state", () => {
    const store = createRoomStore();
    const value: SessionRef = { code: "ABCDEF", seat: "A" };
    store.saveSession("tokenA", value);
    value.seat = "B";
    expect(store.getSession("tokenA")).toEqual({ code: "ABCDEF", seat: "A" });
  });

  test("deleteSession removes only that token", () => {
    const store = createRoomStore();
    store.saveSession("tokenA", { code: "ABCDEF", seat: "A" });
    store.saveSession("tokenB", { code: "ABCDEF", seat: "B" });
    store.deleteSession("tokenA");
    expect(store.getSession("tokenA")).toBeUndefined();
    expect(store.getSession("tokenB")).toEqual({ code: "ABCDEF", seat: "B" });
  });

  test("sessions and rooms are stored separately", () => {
    const store = createRoomStore();
    store.saveSession("tokenA", { code: "ABCDEF", seat: "A" });
    expect(store.codeExists("ABCDEF")).toBe(false);
    expect(store.listRooms()).toEqual([]);
  });
});

describe("roomStore: instances are independent", () => {
  test("a second store does not see rooms or sessions from the first", () => {
    const first = createRoomStore();
    const second = createRoomStore();
    first.saveRoom(makeRoom("ABCDEF"));
    first.saveSession("tokenA", { code: "ABCDEF", seat: "A" });

    expect(second.codeExists("ABCDEF")).toBe(false);
    expect(second.getSession("tokenA")).toBeUndefined();
  });
});
