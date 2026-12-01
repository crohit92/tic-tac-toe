// Countdown to a server deadline (build spec 6.5). Uses the server clock offset so both players see the same number.
import { useCallback, useSyncExternalStore } from "react";

// Whole seconds left until deadlineMs, rounded up and never negative.
export function secondsUntil(deadlineMs: number, serverNowMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - serverNowMs) / 1000));
}

// The current time in whole seconds. The snapshot only changes once a second, so React re-renders at most once a second.
export function currentSecond(): number {
  return Math.floor(Date.now() / 1000);
}

// Returns the seconds left, or null when there is no deadline. Re-renders once a second while a deadline is set.
export function useCountdown(deadlineMs: number | null, serverOffsetMs: number): number | null {
  // Ticks only while a deadline is set, so an idle room does not re-render.
  const subscribe = useCallback(
    (onTick: () => void) => {
      if (deadlineMs === null) return () => undefined;
      const timer = setInterval(onTick, 1000);
      return () => {
        clearInterval(timer);
      };
    },
    [deadlineMs],
  );

  const nowSeconds = useSyncExternalStore(subscribe, currentSecond);
  if (deadlineMs === null) return null;
  return secondsUntil(deadlineMs, nowSeconds * 1000 + serverOffsetMs);
}
