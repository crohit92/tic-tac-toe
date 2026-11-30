// Unit tests for per-connection rate limits (build spec 6.2 and 9; FR-50, NFR-06; WI-92).
// Every test drives a fake clock, so no test waits for real time.
import { describe, expect, test } from "bun:test";
import { createRateLimiter } from "./rateLimit";

// A fake clock the test moves by hand.
function fakeClock(start = 1_000_000) {
  let current = start;
  return {
    now: () => current,
    advance(ms: number) {
      current += ms;
    },
  };
}

describe("room:activity (once every 10 seconds per connection)", () => {
  test("the first call is accepted", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    expect(limiter.allow("s1", "activity")).toBe(true);
  });

  test("calls inside the 10-second interval are ignored", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    expect(limiter.allow("s1", "activity")).toBe(true);
    clock.advance(1);
    expect(limiter.allow("s1", "activity")).toBe(false);
    clock.advance(9_998);
    expect(limiter.allow("s1", "activity")).toBe(false);
  });

  test("a call exactly 10 seconds after the accepted one is accepted", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    expect(limiter.allow("s1", "activity")).toBe(true);
    clock.advance(10_000);
    expect(limiter.allow("s1", "activity")).toBe(true);
  });

  test("ignored calls do not restart the interval", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    expect(limiter.allow("s1", "activity")).toBe(true);
    // Spam every 500 ms for 9.5 seconds, then one more call exactly 10 seconds after the accepted one.
    for (let i = 0; i < 19; i++) {
      clock.advance(500);
      expect(limiter.allow("s1", "activity")).toBe(false);
    }
    clock.advance(500);
    expect(limiter.allow("s1", "activity")).toBe(true);
  });

  test("each connection has its own activity interval", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    expect(limiter.allow("s1", "activity")).toBe(true);
    expect(limiter.allow("s2", "activity")).toBe(true);
    expect(limiter.allow("s1", "activity")).toBe(false);
  });
});

describe("room:join and room:resume (10 per 60 seconds per connection)", () => {
  test("the first 10 calls are accepted and the 11th is rejected", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    for (let i = 0; i < 10; i++) {
      expect(limiter.allow("s1", "join")).toBe(true);
    }
    expect(limiter.allow("s1", "join")).toBe(false);
  });

  test("the window slides: calls free up 60 seconds after they were made", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    // Five calls at t=0 and five at t=30s.
    for (let i = 0; i < 5; i++) limiter.allow("s1", "join");
    clock.advance(30_000);
    for (let i = 0; i < 5; i++) limiter.allow("s1", "join");
    clock.advance(29_999); // t=59.999s: the t=0 calls are still in the window.
    expect(limiter.allow("s1", "join")).toBe(false);
    clock.advance(1); // t=60s: the five t=0 calls have left, the t=30s calls have not.
    for (let i = 0; i < 5; i++) expect(limiter.allow("s1", "join")).toBe(true);
    expect(limiter.allow("s1", "join")).toBe(false);
  });

  test("rejected calls do not use up the budget", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 2 });
    expect(limiter.allow("s1", "join")).toBe(true);
    clock.advance(30_000);
    expect(limiter.allow("s1", "join")).toBe(true);
    // Rejected at t=30s, so it must not extend the window.
    expect(limiter.allow("s1", "join")).toBe(false);
    clock.advance(30_000); // t=60s: the first call has left the window.
    expect(limiter.allow("s1", "join")).toBe(true);
  });

  test("the limit comes from the joinLimit dependency", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 3 });
    expect(limiter.allow("s1", "join")).toBe(true);
    expect(limiter.allow("s1", "join")).toBe(true);
    expect(limiter.allow("s1", "join")).toBe(true);
    expect(limiter.allow("s1", "join")).toBe(false);
  });

  test("the budget is per connection", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 1 });
    expect(limiter.allow("s1", "join")).toBe(true);
    expect(limiter.allow("s1", "join")).toBe(false);
    expect(limiter.allow("s2", "join")).toBe(true);
  });

  test("join and move budgets are independent", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 1 });
    expect(limiter.allow("s1", "join")).toBe(true);
    expect(limiter.allow("s1", "join")).toBe(false);
    expect(limiter.allow("s1", "move")).toBe(true);
  });
});

describe("game:move (20 per second per connection)", () => {
  test("the first 20 calls in one second are accepted and the 21st is rejected", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    for (let i = 0; i < 20; i++) {
      expect(limiter.allow("s1", "move")).toBe(true);
    }
    expect(limiter.allow("s1", "move")).toBe(false);
  });

  test("the budget refills once the 1-second window has passed", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    // Ten calls at t=0 and ten at t=500ms.
    for (let i = 0; i < 10; i++) limiter.allow("s1", "move");
    clock.advance(500);
    for (let i = 0; i < 10; i++) limiter.allow("s1", "move");
    clock.advance(499); // t=999ms: both bursts still in the window.
    expect(limiter.allow("s1", "move")).toBe(false);
    clock.advance(1); // t=1000ms: the t=0 burst has left, the t=500ms burst has not.
    for (let i = 0; i < 10; i++) expect(limiter.allow("s1", "move")).toBe(true);
    expect(limiter.allow("s1", "move")).toBe(false);
  });

  test("calls spread across seconds are not limited", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    for (let second = 0; second < 5; second++) {
      for (let i = 0; i < 20; i++) {
        expect(limiter.allow("s1", "move")).toBe(true);
      }
      clock.advance(1_000);
    }
  });

  test("the budget is per connection", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    for (let i = 0; i < 20; i++) limiter.allow("s1", "move");
    expect(limiter.allow("s1", "move")).toBe(false);
    expect(limiter.allow("s2", "move")).toBe(true);
  });
});

describe("forget (cleared on disconnect)", () => {
  test("forget resets the join budget for that connection", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 1 });
    expect(limiter.allow("s1", "join")).toBe(true);
    expect(limiter.allow("s1", "join")).toBe(false);
    limiter.forget("s1");
    expect(limiter.allow("s1", "join")).toBe(true);
  });

  test("forget resets the move budget for that connection", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    for (let i = 0; i < 20; i++) limiter.allow("s1", "move");
    limiter.forget("s1");
    expect(limiter.allow("s1", "move")).toBe(true);
  });

  test("forget resets the activity interval for that connection", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    expect(limiter.allow("s1", "activity")).toBe(true);
    limiter.forget("s1");
    expect(limiter.allow("s1", "activity")).toBe(true);
  });

  test("forget does not touch other connections", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 1 });
    expect(limiter.allow("s2", "join")).toBe(true);
    limiter.forget("s1");
    expect(limiter.allow("s2", "join")).toBe(false);
  });

  test("forget on an unknown connection does nothing", () => {
    const clock = fakeClock();
    const limiter = createRateLimiter({ now: clock.now, joinLimit: 10 });
    expect(() => limiter.forget("never-seen")).not.toThrow();
    expect(limiter.allow("never-seen", "join")).toBe(true);
  });
});
