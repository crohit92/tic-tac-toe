import { beforeEach, describe, expect, it } from "bun:test";
import {
  NAME_STORAGE_KEY,
  clearSession,
  findStoredRoomCode,
  loadName,
  loadSession,
  saveName,
  saveSession,
  sessionStorageKey,
} from "./session";
import { memoryStorage } from "../test/memoryStorage";

const CODE = "ABCDEF";
const TOKEN = "a".repeat(43);

describe("session storage (build spec 8.4)", () => {
  beforeEach(() => {
    globalThis.localStorage = memoryStorage();
  });

  it("uses the ttt:session:{code} key", () => {
    expect(sessionStorageKey(CODE)).toBe("ttt:session:ABCDEF");
  });

  it("round-trips the session token, seat and name for a room", () => {
    saveSession(CODE, { sessionToken: TOKEN, seat: "B", name: "Ada" });
    expect(loadSession(CODE)).toEqual({ sessionToken: TOKEN, seat: "B", name: "Ada" });
  });

  it("returns null when no session is stored for the code", () => {
    expect(loadSession(CODE)).toBeNull();
  });

  it("clearSession removes only that room's key", () => {
    saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
    saveSession("ZZZZ22", { sessionToken: TOKEN, seat: "A", name: "Bo" });
    clearSession(CODE);
    expect(loadSession(CODE)).toBeNull();
    expect(loadSession("ZZZZ22")).not.toBeNull();
  });

  it("removes and ignores a stored value that is not valid JSON", () => {
    globalThis.localStorage.setItem(sessionStorageKey(CODE), "{not json");
    expect(loadSession(CODE)).toBeNull();
    expect(globalThis.localStorage.getItem(sessionStorageKey(CODE))).toBeNull();
  });

  it("removes and ignores a stored value with an invalid seat or token", () => {
    globalThis.localStorage.setItem(
      sessionStorageKey(CODE),
      JSON.stringify({ sessionToken: "short", seat: "C", name: "Ada" }),
    );
    expect(loadSession(CODE)).toBeNull();
    expect(globalThis.localStorage.getItem(sessionStorageKey(CODE))).toBeNull();
  });

  it("stores the last display name under ttt:name", () => {
    expect(loadName()).toBe("");
    saveName("Ada");
    expect(globalThis.localStorage.getItem(NAME_STORAGE_KEY)).toBe("Ada");
    expect(loadName()).toBe("Ada");
  });

  it("does not throw when storage is unavailable", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("storage disabled");
      },
    });
    try {
      expect(() =>
        saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" }),
      ).not.toThrow();
      expect(loadSession(CODE)).toBeNull();
      expect(loadName()).toBe("");
      expect(() => clearSession(CODE)).not.toThrow();
    } finally {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  it("findStoredRoomCode returns the room of a valid stored session, and null when there is none", () => {
    expect(findStoredRoomCode()).toBeNull();
    saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
    expect(findStoredRoomCode()).toBe(CODE);
  });

  it("findStoredRoomCode skips and removes a stored value that fails validation", () => {
    localStorage.setItem(sessionStorageKey("BROKEN"), "not json");
    saveSession(CODE, { sessionToken: TOKEN, seat: "A", name: "Ada" });
    expect(findStoredRoomCode()).toBe(CODE);
    expect(localStorage.getItem(sessionStorageKey("BROKEN"))).toBeNull();
  });
});
