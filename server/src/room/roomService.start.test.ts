// Unit tests for the first game's start delay (build spec 7.2 step 5; OQ-3). After START_DELAY_MS
// the room moves from "starting" to "playing". Scheduled jobs are run by hand, so no test waits for
// real time (ENG-13). Each test builds its own store and fakes (ENG-15).
import { describe, expect, test } from "bun:test";
import { createRoomStore, type RoomStore } from "./roomStore";
import { createRoomService, type RoomEvents, type RoomService } from "./roomService";

const ROOM_CODE_CHARS = [9, 29, 14, 26, 11, 15]; // K7Q4MR, see roomService.test.ts
const START_DELAY_MS = 3_000;
const TOKEN_A = "A".repeat(43);
const TOKEN_B = "B".repeat(43);

interface Harness {
  service: RoomService;
  store: RoomStore;
  scheduled: { job: () => void; delayMs: number }[];
  // Runs every job scheduled so far, then forgets them (what a real timer does).
  fireTimers(): void;
}

function makeHarness(): Harness {
  const store = createRoomStore();
  const scheduled: { job: () => void; delayMs: number }[] = [];
  const events: RoomEvents = {
    roomChanged: () => undefined,
    opponentLeft: () => undefined,
    opponentDisconnected: () => undefined,
    opponentReconnected: () => undefined,
    roomClosed: () => undefined,
  };
  const randomQueue = [...ROOM_CODE_CHARS, 0];
  const tokens = [TOKEN_A, TOKEN_B];
  const service = createRoomService({
    store,
    now: () => 1_000,
    randomInt: (max) => {
      const next = randomQueue.shift();
      if (next === undefined || next >= max) throw new Error("scripted random source failed");
      return next;
    },
    randomToken: () => tokens.shift() ?? "",
    schedule: (job, delayMs) => scheduled.push({ job, delayMs }),
    events,
    config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: START_DELAY_MS },
  });
  return {
    service,
    store,
    scheduled,
    fireTimers() {
      const jobs = scheduled.splice(0, scheduled.length);
      for (const { job } of jobs) job();
    },
  };
}

// Creates the room and joins it, so game 1 is in the "starting" phase.
function joinedRoom(h: Harness): string {
  const created = h.service.createRoom({ name: "Ann", socketId: "sockA" });
  if (!created.ok) throw new Error(`setup failed: ${created.error}`);
  const joined = h.service.joinRoom({ code: created.code, name: "Bo", socketId: "sockB" });
  if (!joined.ok) throw new Error(`setup failed: ${joined.error}`);
  return created.code;
}

describe("start delay for game 1 (build spec 7.2 step 5)", () => {
  test("joining schedules the start after START_DELAY_MS, and the room is starting until it runs", () => {
    const h = makeHarness();
    const code = joinedRoom(h);

    expect(h.store.getRoom(code)?.phase).toBe("starting");
    expect(h.scheduled.map((s) => s.delayMs)).toEqual([START_DELAY_MS]);
  });

  test("when the delay ends, game 1 moves to playing and a move is accepted", () => {
    const h = makeHarness();
    const code = joinedRoom(h);

    h.fireTimers();

    expect(h.store.getRoom(code)?.phase).toBe("playing");
    expect(h.service.applyMove({ socketId: "sockA", index: 0 })).toEqual({ ok: true });
  });

  test("a pause during the delay keeps the room paused when the job runs, and resuming starts the delay again", () => {
    const h = makeHarness();
    const code = joinedRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });

    h.fireTimers();
    expect(h.store.getRoom(code)?.phase).toBe("paused_disconnect");

    const resumed = h.service.resumeRoom({ code, sessionToken: TOKEN_B, socketId: "sockB2" });
    expect(resumed.ok).toBe(true);
    expect(h.store.getRoom(code)?.phase).toBe("starting");
    expect(h.scheduled.map((s) => s.delayMs)).toEqual([START_DELAY_MS]);

    h.fireTimers();
    expect(h.store.getRoom(code)?.phase).toBe("playing");
  });
});
