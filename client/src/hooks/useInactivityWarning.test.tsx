import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startActivityReporting } from "../lib/activity";
import { useInactivityWarning, warningMinutes } from "./useInactivityWarning";

const NOW = 1_000_000;
const MINUTE = 60_000;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setClock(): void {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));
}

// Starts the real reporter on the document, as the room page does, so input reaches the hook.
function startReporter(): () => void {
  return startActivityReporting({ target: document, now: () => Date.now(), send: () => undefined });
}

describe("warningMinutes", () => {
  it("rounds seconds up to whole minutes, never below one", () => {
    expect(warningMinutes(300)).toBe(5);
    expect(warningMinutes(241)).toBe(5);
    expect(warningMinutes(120)).toBe(2);
    expect(warningMinutes(1)).toBe(1);
  });
});

describe("useInactivityWarning (build spec 8.3, FR-50)", () => {
  it("shows nothing while more than five minutes remain", () => {
    setClock();
    const { result } = renderHook(() => useInactivityWarning(NOW + 6 * MINUTE, 0, true));
    expect(result.current).toBeNull();
  });

  it("shows the minutes left once five minutes or less remain", () => {
    setClock();
    const { result } = renderHook(() => useInactivityWarning(NOW + 5 * MINUTE, 0, true));
    expect(result.current).toBe(5);

    act(() => {
      vi.advanceTimersByTime(MINUTE + 1_000);
    });
    expect(result.current).toBe(4);
  });

  it("uses the server clock offset", () => {
    setClock();
    // Server time is local time plus 2 minutes, so a deadline 7 local minutes away is 5 server minutes away.
    const { result } = renderHook(() => useInactivityWarning(NOW + 7 * MINUTE, 2 * MINUTE, true));
    expect(result.current).toBe(5);
  });

  it("shows nothing while the player is disconnected", () => {
    setClock();
    const { result } = renderHook(() => useInactivityWarning(NOW + MINUTE, 0, false));
    expect(result.current).toBeNull();
  });

  it("hides after the player acts, and stays hidden until the deadline changes", () => {
    setClock();
    const stop = startReporter();
    const { result, rerender } = renderHook(
      ({ deadline }: { deadline: number }) => useInactivityWarning(deadline, 0, true),
      { initialProps: { deadline: NOW + 3 * MINUTE } },
    );
    expect(result.current).toBe(3);

    act(() => {
      document.dispatchEvent(new Event("pointermove"));
    });
    expect(result.current).toBeNull();

    // The server reports the same deadline again: the warning stays hidden.
    rerender({ deadline: NOW + 3 * MINUTE });
    expect(result.current).toBeNull();

    // The server moved the deadline (the player's activity reached it): the warning may show again.
    rerender({ deadline: NOW + 4 * MINUTE });
    expect(result.current).toBe(4);
    stop();
  });

  it("does not hide for focus, blur or visibility changes", () => {
    setClock();
    const stop = startReporter();
    const { result } = renderHook(() => useInactivityWarning(NOW + 3 * MINUTE, 0, true));

    act(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe(3);
    stop();
  });
});
