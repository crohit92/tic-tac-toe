// The server's current time in ms, re-read once a second while enabled (build spec 6.5). The room
// screen uses it to show the timers, so both players see the same totals.
import { useCallback, useSyncExternalStore } from "react";
import { currentSecond } from "./useCountdown";

export function useServerClock(enabled: boolean, serverOffsetMs: number): number {
  // Ticks only while enabled, so a page with no room does not re-render.
  const subscribe = useCallback(
    (onTick: () => void) => {
      if (!enabled) return () => undefined;
      const timer = setInterval(onTick, 1000);
      return () => {
        clearInterval(timer);
      };
    },
    [enabled],
  );
  const nowSeconds = useSyncExternalStore(subscribe, currentSecond);
  return nowSeconds * 1000 + serverOffsetMs;
}
