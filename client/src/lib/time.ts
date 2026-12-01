// Timer display (build spec 6.5, 8.2; FR-41 to FR-44). Pure functions: the browser never decides a
// total itself beyond adding the time since the server's sample, so both players see the same numbers.

// FR-44: HH:MM:SS, or MM:SS when under an hour. Whole seconds, rounded down.
export function formatClock(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pair = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${pair(hours)}:${pair(minutes)}:${pair(seconds)}`
    : `${pair(minutes)}:${pair(seconds)}`;
}

// One player's reading from the room view (protocol RoomView.timers).
export interface TimerReading {
  totalMs: number;
  running: boolean;
}

// The time to show now. `sampledAt` is the server time of the view (serverNow); `serverNow` is the
// current server time (local clock plus the server offset). A running clock has added the time since
// the sample; a stopped one (disconnected or empty seat) shows its total unchanged (AC-18, A2).
export function liveTotalMs(timer: TimerReading, sampledAt: number, serverNow: number): number {
  return timer.totalMs + (timer.running ? Math.max(0, serverNow - sampledAt) : 0);
}
