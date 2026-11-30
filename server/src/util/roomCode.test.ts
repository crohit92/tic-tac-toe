// Unit tests for room code generation and format (A9, build spec 7.1, 7.2).
import { describe, expect, test } from "bun:test";
import { ROOM_CODE_PATTERN } from "../../../shared/src/protocol";
import { generateRoomCode, isValidRoomCode, ROOM_CODE_ALPHABET } from "./roomCode";

describe("room code alphabet (A9)", () => {
  test("has 32 characters with no duplicates", () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(32);
  });

  test("excludes the look-alike characters O, 0, I and 1", () => {
    for (const ch of ["O", "0", "I", "1"]) {
      expect(ROOM_CODE_ALPHABET).not.toContain(ch);
    }
  });

  test("matches the shared ROOM_CODE_PATTERN for every character", () => {
    for (const ch of ROOM_CODE_ALPHABET) {
      expect(ROOM_CODE_PATTERN.test(ch.repeat(6))).toBe(true);
    }
  });
});

describe("generateRoomCode", () => {
  test("builds a 6-character code by indexing the alphabet", () => {
    // Indices 9, 29, 14, 26, 11, 15 spell K7Q4MR.
    const values = [9, 29, 14, 26, 11, 15];
    const code = generateRoomCode((max) => {
      expect(max).toBe(32);
      return values.shift() ?? 0;
    });
    expect(code).toBe("K7Q4MR");
  });

  test("every generated code matches the shared pattern, over the full range of indices", () => {
    for (let start = 0; start < 32; start++) {
      let counter = start;
      const code = generateRoomCode(() => {
        const value = counter % 32;
        counter += 7;
        return value;
      });
      expect(code).toHaveLength(6);
      expect(code).toMatch(ROOM_CODE_PATTERN);
    }
  });
});

describe("isValidRoomCode", () => {
  test("accepts a 6-character code from the alphabet", () => {
    expect(isValidRoomCode("K7Q4MR")).toBe(true);
    expect(isValidRoomCode("ABCDEF")).toBe(true);
  });

  test("rejects lower-case letters (the caller must normalise first)", () => {
    expect(isValidRoomCode("k7q4mr")).toBe(false);
  });

  test("rejects wrong lengths and look-alike characters", () => {
    expect(isValidRoomCode("K7Q4M")).toBe(false);
    expect(isValidRoomCode("K7Q4MRX")).toBe(false);
    expect(isValidRoomCode("K7Q4M0")).toBe(false);
    expect(isValidRoomCode("")).toBe(false);
  });
});
