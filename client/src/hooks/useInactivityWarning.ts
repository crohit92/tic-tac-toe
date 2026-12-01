// The inactivity warning (build spec 8.3, FR-50): shown from five minutes before the room closes,
// while the player is connected, until they interact with the page.
import { useEffect, useState } from "react";
import { onUserActivity } from "../lib/activity";
import { useCountdown } from "./useCountdown";

// The warning shows when this many seconds or fewer remain (build spec 8.3: 5 minutes).
export const WARNING_WINDOW_SECONDS = 5 * 60;

// Whole minutes for the warning text, rounded up and at least 1, so "1 minute" is never shown as 0.
export function warningMinutes(secondsLeft: number): number {
  return Math.max(1, Math.ceil(secondsLeft / 60));
}

// Returns the minutes to show, or null when no warning should show.
// The deadline is the server's inactivityDeadline (epoch ms), read with the server clock offset.
export function useInactivityWarning(
  deadlineMs: number | null,
  serverOffsetMs: number,
  connected: boolean,
): number | null {
  const secondsLeft = useCountdown(deadlineMs, serverOffsetMs);
  const [hidden, setHidden] = useState(false);
  const [hiddenForDeadline, setHiddenForDeadline] = useState(deadlineMs);

  // A new deadline from the server means the room's clock moved, so the warning may show again.
  if (deadlineMs !== hiddenForDeadline) {
    setHiddenForDeadline(deadlineMs);
    setHidden(false);
  }

  // Any real input hides the warning until the next deadline.
  useEffect(() => onUserActivity(() => setHidden(true)), []);

  if (!connected || hidden || secondsLeft === null || secondsLeft > WARNING_WINDOW_SECONDS) {
    return null;
  }
  return warningMinutes(secondsLeft);
}
