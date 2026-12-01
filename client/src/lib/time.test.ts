// Timer display rules (FR-44, build spec 6.5). The clock inputs are plain numbers, so no timers are faked.
import { describe, expect, it } from "vitest";
import { formatClock, liveTotalMs } from "./time";

describe("formatClock (FR-44)", () => {
  it("shows MM:SS under an hour", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(9_999)).toBe("00:09");
    expect(formatClock(754_000)).toBe("12:34");
    expect(formatClock(3_599_999)).toBe("59:59");
  });

  it("shows HH:MM:SS from one hour", () => {
    expect(formatClock(3_600_000)).toBe("01:00:00");
    expect(formatClock(3_723_000)).toBe("01:02:03");
  });

  it("never shows a negative time", () => {
    expect(formatClock(-5_000)).toBe("00:00");
  });
});

describe("liveTotalMs (AC-18, 6.5)", () => {
  it("adds the time since the sample while the clock runs", () => {
    expect(liveTotalMs({ totalMs: 5_000, running: true }, 1_000_000, 1_003_000)).toBe(8_000);
  });

  it("keeps the total unchanged while the clock is stopped", () => {
    expect(liveTotalMs({ totalMs: 5_000, running: false }, 1_000_000, 1_003_000)).toBe(5_000);
  });

  it("never runs backwards when the local clock is behind the sample", () => {
    expect(liveTotalMs({ totalMs: 5_000, running: true }, 1_000_000, 999_000)).toBe(5_000);
  });
});
