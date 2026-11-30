// Player timers: time spent in the room per player, and the combined total. Sources: build spec
// 7.8 (FR-41 to FR-45), A2 (a player's clock runs while connected), A3 (the total is the sum of
// both clocks), ADR 0004 (timers are computed on the server).
//
// Rules (module architecture 4.2, engineering standards ENG-48):
// - Every function takes `now` as an argument. This file never calls Date.now.
// - Functions are pure: they return new values and never change their input.
// - Only the server stores connectedSince. The browser shows totals using a server clock offset.
import type { Player, Seat } from "../../../shared/src/protocol";

// The fields a timer reads. Player satisfies this shape.
export type TimedPlayer = Pick<Player, "connected" | "connectedSince" | "timeAccumulatedMs">;

// Time spent so far: closed intervals plus the open one, if the player is connected (A2).
export function totalMs(player: TimedPlayer, now: number): number {
  if (player.connectedSince === null) return player.timeAccumulatedMs;
  return player.timeAccumulatedMs + Math.max(0, now - player.connectedSince);
}

// Ends the open interval (disconnect or leave). The time is added to timeAccumulatedMs, so the
// total stays the same from this point on. A player who is not connected is returned unchanged.
export function closeInterval<P extends TimedPlayer>(player: P, now: number): P {
  if (player.connectedSince === null) return { ...player, connected: false };
  return {
    ...player,
    connected: false,
    connectedSince: null,
    timeAccumulatedMs: totalMs(player, now),
  };
}

// Starts a new interval (resume after a refresh or reconnect). The time already spent is kept.
// A player who is already connected keeps the interval they have, so resume is safe to repeat.
export function openInterval<P extends TimedPlayer>(player: P, now: number): P {
  if (player.connectedSince !== null) return { ...player, connected: true };
  return { ...player, connected: true, connectedSince: now };
}

// Sum of both players' totals (A3).
export function combinedMs(a: number, b: number): number {
  return a + b;
}

// The timers block of the room view (protocol RoomView.timers). An empty seat has no clock, so it
// counts as 0 and is not running.
export interface TimersView {
  A: { totalMs: number; running: boolean };
  B: { totalMs: number; running: boolean };
  combinedMs: number;
}

export function timersView(players: Record<Seat, TimedPlayer | null>, now: number): TimersView {
  const a = timerFor(players.A, now);
  const b = timerFor(players.B, now);
  return { A: a, B: b, combinedMs: combinedMs(a.totalMs, b.totalMs) };
}

function timerFor(player: TimedPlayer | null, now: number): { totalMs: number; running: boolean } {
  if (player === null) return { totalMs: 0, running: false };
  return { totalMs: totalMs(player, now), running: player.connectedSince !== null };
}
