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
  clock: { t: number };
  scheduled: { job: () => void; delayMs: number; dueAt: number }[];
  // Runs every job scheduled so far, in due order, moving the clock to each due time first, then
  // forgets them (what a real timer does).
  fireTimers(): void;
}

function makeHarness(): Harness {
  const store = createRoomStore();
  const clock = { t: 1_000 };
  const scheduled: { job: () => void; delayMs: number; dueAt: number }[] = [];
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
    now: () => clock.t,
    randomInt: (max) => {
      const next = randomQueue.shift();
      if (next === undefined || next >= max) throw new Error("scripted random source failed");
      return next;
    },
    randomToken: () => tokens.shift() ?? "",
    schedule: (job, delayMs) => scheduled.push({ job, delayMs, dueAt: clock.t + delayMs }),
    events,
    config: { roomInactivityMs: 1_800_000, nextGameDelayMs: 10_000, startDelayMs: START_DELAY_MS },
  });
  return {
    service,
    store,
    clock,
    scheduled,
    fireTimers() {
      const jobs = scheduled.splice(0, scheduled.length).sort((a, b) => a.dueAt - b.dueAt);
      for (const { job, dueAt } of jobs) {
        clock.t = Math.max(clock.t, dueAt);
        job();
      }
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

  test("joining sets nextGameAt to the end of the delay, so clients can count down from 3", () => {
    const h = makeHarness();
    const code = joinedRoom(h);

    expect(h.store.getRoom(code)?.nextGameAt).toBe(1_000 + START_DELAY_MS);
  });

  test("when the delay ends, nextGameAt is cleared", () => {
    const h = makeHarness();
    const code = joinedRoom(h);

    h.fireTimers();

    expect(h.store.getRoom(code)?.phase).toBe("playing");
    expect(h.store.getRoom(code)?.nextGameAt).toBeNull();
  });

  test("a timer left over from before a pause does not start game 1 early", () => {
    const h = makeHarness();
    const code = joinedRoom(h); // first job due at 4_000
    h.service.handleDisconnect({ socketId: "sockB" });
    h.clock.t = 1_500;
    h.service.resumeRoom({ code, sessionToken: TOKEN_B, socketId: "sockB2" }); // new delay ends at 4_500

    h.clock.t = 4_000;
    h.scheduled[0]!.job(); // the old job runs before the new delay has ended

    expect(h.store.getRoom(code)?.phase).toBe("starting");
    expect(h.store.getRoom(code)?.nextGameAt).toBe(4_500);
    // It waits for the rest of the new delay rather than giving up.
    expect(h.scheduled.at(-1)?.delayMs).toBe(500);

    h.fireTimers();
    expect(h.store.getRoom(code)?.phase).toBe("playing");
  });

  test("a start job that fires a moment early still starts game 1 once the delay has ended", () => {
    const h = makeHarness();
    const code = joinedRoom(h); // due at 4_000

    h.clock.t = 3_999;
    h.scheduled[0]!.job();
    expect(h.store.getRoom(code)?.phase).toBe("starting");

    h.clock.t = 4_000;
    h.scheduled.at(-1)!.job();
    expect(h.store.getRoom(code)?.phase).toBe("playing");
  });

  test("resuming into the delay sets nextGameAt again from the resume time", () => {
    const h = makeHarness();
    const code = joinedRoom(h);
    h.service.handleDisconnect({ socketId: "sockB" });
    h.clock.t = 2_000;

    h.service.resumeRoom({ code, sessionToken: TOKEN_B, socketId: "sockB2" });

    expect(h.store.getRoom(code)?.nextGameAt).toBe(2_000 + START_DELAY_MS);
  });
});
