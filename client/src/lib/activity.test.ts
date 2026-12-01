import { describe, expect, it } from "bun:test";
import {
  ACTIVITY_EVENTS,
  ACTIVITY_INTERVAL_MS,
  onUserActivity,
  startActivityReporting,
} from "./activity";

// A controllable clock and a counter of room:activity sends, wired to a plain EventTarget.
function setup() {
  const target = new EventTarget();
  let time = 0;
  let sends = 0;
  const stop = startActivityReporting({
    target,
    now: () => time,
    send: () => {
      sends += 1;
    },
  });
  return {
    target,
    stop,
    sends: () => sends,
    at(ms: number) {
      time = ms;
    },
    fire(type: string) {
      target.dispatchEvent(new Event(type));
    },
  };
}

describe("activity reporting (build spec 8.7, FR-50)", () => {
  it("counts each of the six input kinds", () => {
    const names: string[] = [...ACTIVITY_EVENTS];
    expect(names.sort()).toEqual(
      ["keydown", "pointerdown", "pointermove", "scroll", "touchstart", "wheel"].sort(),
    );
    for (const type of ACTIVITY_EVENTS) {
      const h = setup();
      h.fire(type);
      expect(h.sends()).toBe(1);
      h.stop();
    }
  });

  it("sends at most once every 15 seconds", () => {
    const h = setup();
    h.at(0);
    h.fire("pointermove");
    h.at(5_000);
    h.fire("keydown");
    h.at(14_999);
    h.fire("wheel");
    expect(h.sends()).toBe(1);

    h.at(ACTIVITY_INTERVAL_MS);
    h.fire("pointerdown");
    expect(h.sends()).toBe(2);

    h.at(20_000);
    h.fire("scroll");
    expect(h.sends()).toBe(2);
    h.stop();
  });

  it("does not count focus, blur or visibility changes", () => {
    const h = setup();
    h.fire("focus");
    h.fire("blur");
    h.fire("visibilitychange");
    expect(h.sends()).toBe(0);
    h.stop();
  });

  it("still notifies local listeners of input inside the 15-second window", () => {
    const h = setup();
    let heard = 0;
    const unsubscribe = onUserActivity(() => {
      heard += 1;
    });
    h.at(0);
    h.fire("pointermove");
    h.at(1_000);
    h.fire("pointermove");
    expect(heard).toBe(2);
    expect(h.sends()).toBe(1);
    unsubscribe();
    h.stop();
  });

  it("stops listening when stopped", () => {
    const h = setup();
    h.stop();
    h.fire("pointermove");
    expect(h.sends()).toBe(0);
  });
});
