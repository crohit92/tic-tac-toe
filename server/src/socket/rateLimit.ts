// Per-connection rate limits (build spec 6.2 and 9; FR-50, NFR-06; module architecture 4.7).
// State lives only in memory, keyed by socket id. The caller must call forget() on disconnect so
// the map does not grow without bound. The clock is passed in, so tests use a fake clock.

export type RateLimitAction = "join" | "move" | "activity";

export interface RateLimiter {
  // Returns true and records the call when it is within the limit for this action. Returns false
  // and records nothing when it is over the limit. Rejected calls do not extend the window.
  allow(key: string, action: RateLimitAction): boolean;
  // Clears every limit entry for this key. Called when the connection disconnects.
  forget(key: string): void;
}

// room:activity is accepted at most once every 10 seconds per socket (6.2).
export const ACTIVITY_INTERVAL_MS = 10_000;
// room:join and room:resume share one budget per socket (NFR-06, 6.2).
export const JOIN_WINDOW_MS = 60_000;
// game:move is limited to 20 per second per socket (6.2).
export const MOVE_LIMIT = 20;
export const MOVE_WINDOW_MS = 1_000;

interface ConnectionLimits {
  lastActivityAt: number | null;
  // Accepted call times inside the current window, oldest first.
  joinTimes: number[];
  moveTimes: number[];
}

export function createRateLimiter(deps: { now: () => number; joinLimit: number }): RateLimiter {
  const connections = new Map<string, ConnectionLimits>();

  function limitsFor(key: string): ConnectionLimits {
    let limits = connections.get(key);
    if (limits === undefined) {
      limits = { lastActivityAt: null, joinTimes: [], moveTimes: [] };
      connections.set(key, limits);
    }
    return limits;
  }

  // Drops call times that have left the window. A call at time t counts until t + windowMs.
  function pruneWindow(times: number[], now: number, windowMs: number): void {
    while (times.length > 0 && now - (times[0] as number) >= windowMs) times.shift();
  }

  // Sliding-window check shared by join and move.
  function allowWindowed(times: number[], limit: number, windowMs: number, now: number): boolean {
    pruneWindow(times, now, windowMs);
    if (times.length >= limit) return false;
    times.push(now);
    return true;
  }

  return {
    allow(key, action) {
      const now = deps.now();
      const limits = limitsFor(key);

      if (action === "activity") {
        // Extra calls inside the interval are ignored. Only accepted calls start a new interval.
        if (limits.lastActivityAt !== null && now - limits.lastActivityAt < ACTIVITY_INTERVAL_MS) {
          return false;
        }
        limits.lastActivityAt = now;
        return true;
      }

      if (action === "join") {
        return allowWindowed(limits.joinTimes, deps.joinLimit, JOIN_WINDOW_MS, now);
      }

      return allowWindowed(limits.moveTimes, MOVE_LIMIT, MOVE_WINDOW_MS, now);
    },

    forget(key) {
      connections.delete(key);
    },
  };
}
