import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCountdown } from "./useCountdown";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useCountdown", () => {
  it("returns null when there is no deadline", () => {
    const { result } = renderHook(() => useCountdown(null, 0));
    expect(result.current).toBeNull();
  });

  it("applies the server clock offset to the local time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(50_000));
    // Local time 50 000 plus the 2 000 ms offset is server time 52 000, so a deadline at 55 000 is 3 seconds away.
    const { result } = renderHook(() => useCountdown(55_000, 2_000));
    expect(result.current).toBe(3);
  });

  it("re-reads the time every second and reaches zero at the deadline", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));
    const { result } = renderHook(() => useCountdown(2_000, 0));
    expect(result.current).toBe(2);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(1);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current).toBe(0);
  });
});
