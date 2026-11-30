// Session tokens and display names are never logged (ENG-55, build spec section 9).
// Drives real room create and join calls, with console output captured, and checks that neither
// the session token nor the display name appears in any console method's output.
import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { createRoomStore } from "./roomStore";
import { createRoomService, type RoomEvents, type RoomService } from "./roomService";

const CREATOR_TOKEN = "TOKEN-CREATOR-7f3a9c1e5b2d8046-SECRET";
const JOINER_TOKEN = "TOKEN-JOINER-2b8e0d4f6a1c9375-SECRET";
const CREATOR_NAME = "Ada Lovelace Display";
const JOINER_NAME = "Grace Hopper Display";
// Index of each character in ROOM_CODE_ALPHABET: K7Q4MR.
const CODE_K7Q4MR = [9, 29, 14, 26, 11, 15];

const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug", "trace"] as const;

// Everything written to the console by any method, one entry per call.
let written: string[] = [];

// Every console method is replaced by a spy that records its arguments and swallows the output.
beforeEach(() => {
  written = [];
  for (const method of CONSOLE_METHODS) {
    spyOn(console, method).mockImplementation((...args: unknown[]) => {
      written.push(
        args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "),
      );
    });
  }
});

afterEach(() => {
  mock.restore();
});

function consoleOutput(): string {
  return written.join("\n");
}

function makeService(): RoomService {
  const queue = [...CODE_K7Q4MR, 0]; // six code characters, then the X seat draw (0 picks seat A)
  const tokens = [CREATOR_TOKEN, JOINER_TOKEN];
  const events: RoomEvents = {
    roomChanged: () => undefined,
    opponentLeft: () => undefined,
    opponentDisconnected: () => undefined,
    opponentReconnected: () => undefined,
    roomClosed: () => undefined,
  };
  return createRoomService({
    store: createRoomStore(),
    now: () => 1_000,
    randomInt: (max) => {
      const next = queue.shift();
      if (next === undefined || next >= max) throw new Error("scripted random source failed");
      return next;
    },
    randomToken: () => {
      const next = tokens.shift();
      if (next === undefined) throw new Error("scripted token source ran out");
      return next;
    },
    events,
    schedule: () => undefined,
    config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: 3_000 },
  });
}

describe("logging rules (ENG-55)", () => {
  test("creating and joining a room logs neither the session token nor the display names", () => {
    const service = makeService();
    const created = service.createRoom({ name: CREATOR_NAME, socketId: "sockA" });
    const joined = service.joinRoom({ code: "K7Q4MR", name: JOINER_NAME, socketId: "sockB" });
    expect(created.ok).toBe(true);
    expect(joined.ok).toBe(true);

    const output = consoleOutput();
    expect(output).not.toContain(CREATOR_TOKEN);
    expect(output).not.toContain(JOINER_TOKEN);
    expect(output).not.toContain(CREATOR_NAME);
    expect(output).not.toContain(JOINER_NAME);
  });

  test("a refused join, which carries a display name, logs neither the name nor any token", () => {
    const service = makeService();
    service.createRoom({ name: CREATOR_NAME, socketId: "sockA" });
    const refused = service.joinRoom({ code: "ZZZZZZ", name: JOINER_NAME, socketId: "sockB" });
    expect(refused).toEqual({ ok: false, error: "ROOM_NOT_FOUND" });

    const output = consoleOutput();
    expect(output).not.toContain(JOINER_NAME);
    expect(output).not.toContain(CREATOR_TOKEN);
  });
});
