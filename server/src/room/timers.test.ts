// Unit tests for player timers (build spec 7.8; FR-41 to FR-45; A2, A3; AC-18).
// Every test passes `now` explicitly, so no test waits for real time (ADR 0007, ENG-13).
import { describe, expect, test } from "bun:test";
import type { Player } from "../../../shared/src/protocol";
import {
  closeInterval,
  combinedMs,
  openInterval,
  timersView,
  totalMs,
  type TimedPlayer,
} from "./timers";

// A connected player who joined at `since` with no earlier time.
function connectedAt(since: number): TimedPlayer {
  return { connected: true, connectedSince: since, timeAccumulatedMs: 0 };
}

// A full Player record for tests that need one (the fields timers do not read are filler).
function playerRecord(overrides: Partial<Player>): Player {
  return {
    seat: "A",
    name: "Ann",
    mark: "X",
    sessionToken: "A".repeat(43),
    connected: true,
    connectedSince: 1_000,
    timeAccumulatedMs: 0,
    wins: 0,
    ...overrides,
  };
}

describe("totalMs (FR-41, A2)", () => {
  test("a connected player's total grows with now", () => {
    const p = connectedAt(1_000);
    expect(totalMs(p, 1_000)).toBe(0);
    expect(totalMs(p, 4_500)).toBe(3_500);
  });

  test("a disconnected player's total does not grow with now", () => {
    const p: TimedPlayer = { connected: false, connectedSince: null, timeAccumulatedMs: 2_000 };
    expect(totalMs(p, 5_000)).toBe(2_000);
    expect(totalMs(p, 90_000)).toBe(2_000);
  });

  test("a negative elapsed time is counted as zero", () => {
    expect(totalMs(connectedAt(5_000), 4_000)).toBe(0);
  });
});

describe("disconnect (build spec 7.4, A2)", () => {
  test("closeInterval stops the clock: the total is fixed from the disconnect on", () => {
    const connected = connectedAt(1_000);
    const disconnected = closeInterval(connected, 4_000);

    expect(disconnected).toEqual({
      connected: false,
      connectedSince: null,
      timeAccumulatedMs: 3_000,
    });
    expect(totalMs(disconnected, 4_000)).toBe(3_000);
    expect(totalMs(disconnected, 60_000)).toBe(3_000);
  });

  test("closeInterval does not change the input player", () => {
    const connected = connectedAt(1_000);
    closeInterval(connected, 4_000);
    expect(connected).toEqual({ connected: true, connectedSince: 1_000, timeAccumulatedMs: 0 });
  });

  test("closeInterval keeps the other Player fields", () => {
    const p = playerRecord({ wins: 2, name: "Bo" });
    const closed = closeInterval(p, 3_000);
    expect(closed.wins).toBe(2);
    expect(closed.name).toBe("Bo");
    expect(closed.timeAccumulatedMs).toBe(2_000);
  });

  test("closing an already closed interval changes nothing", () => {
    const p: TimedPlayer = { connected: false, connectedSince: null, timeAccumulatedMs: 2_000 };
    expect(closeInterval(p, 9_000)).toEqual(p);
    expect(totalMs(closeInterval(p, 9_000), 9_000)).toBe(2_000);
  });
});

describe("resume (build spec 7.4, FR-45)", () => {
  test("openInterval after a disconnect keeps the time already spent", () => {
    const afterDisconnect = closeInterval(connectedAt(1_000), 4_000); // 3 s spent
    const resumed = openInterval(afterDisconnect, 10_000);

    expect(resumed).toEqual({ connected: true, connectedSince: 10_000, timeAccumulatedMs: 3_000 });
    expect(totalMs(resumed, 10_000)).toBe(3_000);
    expect(totalMs(resumed, 12_000)).toBe(5_000);
  });

  test("time while disconnected does not count after resume", () => {
    // Connected 0 to 2 s, away 2 to 100 s, connected again 100 to 103 s: 5 s in total.
    let p: TimedPlayer = connectedAt(0);
    p = closeInterval(p, 2_000);
    p = openInterval(p, 100_000);
    expect(totalMs(p, 103_000)).toBe(5_000);
  });

  test("openInterval on a connected player keeps the open interval", () => {
    const p = connectedAt(1_000);
    const again = openInterval(p, 5_000);
    expect(again).toEqual({ connected: true, connectedSince: 1_000, timeAccumulatedMs: 0 });
    expect(totalMs(again, 5_000)).toBe(4_000);
  });

  test("several disconnect and resume cycles add up", () => {
    let p: TimedPlayer = connectedAt(0);
    p = closeInterval(p, 1_000); // 1 s
    p = openInterval(p, 2_000);
    p = closeInterval(p, 4_000); // 1 s + 2 s = 3 s
    p = openInterval(p, 9_000);
    expect(totalMs(p, 10_000)).toBe(4_000);
  });
});

describe("leave (FR-46, build spec 7.6)", () => {
  test("a player who leaves has their time closed the same way as a disconnect", () => {
    const left = closeInterval(connectedAt(1_000), 6_000);
    expect(totalMs(left, 50_000)).toBe(5_000);
  });
});

describe("combined total (A3, FR-42)", () => {
  test("combinedMs is the sum of both totals", () => {
    expect(combinedMs(3_000, 4_500)).toBe(7_500);
  });

  test("combined total keeps running while one player is disconnected", () => {
    const a = closeInterval(connectedAt(0), 2_000); // A away after 2 s
    const b = connectedAt(0); // B still in the room
    const view = timersView({ A: a, B: b }, 5_000);
    expect(view.A).toEqual({ totalMs: 2_000, running: false });
    expect(view.B).toEqual({ totalMs: 5_000, running: true });
    expect(view.combinedMs).toBe(7_000);
  });

  test("a timer keeps running while waiting for the second player (A3)", () => {
    // Seat A joined at 0; seat B has not joined yet.
    const view = timersView({ A: connectedAt(0), B: null }, 8_000);
    expect(view.A).toEqual({ totalMs: 8_000, running: true });
    expect(view.B).toEqual({ totalMs: 0, running: false });
    expect(view.combinedMs).toBe(8_000);
  });

  test("timersView counts a player who has left as 0 when their seat is empty", () => {
    const view = timersView({ A: null, B: null }, 1_000);
    expect(view).toEqual({
      A: { totalMs: 0, running: false },
      B: { totalMs: 0, running: false },
      combinedMs: 0,
    });
  });
});
