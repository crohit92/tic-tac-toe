// Periodic sweep: the backstop for room timers (build spec 7.7; module architecture 4.5).
// Each tick calls the room service's due-task check, so a countdown whose in-process timer did not
// fire is still handled within one interval.
//
// Rules (module architecture 4.5, ADR 0003):
// - The interval is injected through `every` so tests drive ticks by hand, without real waiting.
// - The sweep holds no room state. It only asks the service to act.
import type { RoomService } from "./roomService";

export interface SweepDeps {
  service: Pick<RoomService, "runDueTasks">;
  intervalMs: number;
  // Starts a repeating job and returns a handle that cancels it. Defaults to the global timer.
  every?: (job: () => void, intervalMs: number) => () => void;
}

const globalEvery = (job: () => void, intervalMs: number): (() => void) => {
  const handle = setInterval(job, intervalMs);
  return () => clearInterval(handle);
};

export function startSweep(deps: SweepDeps): { stop(): void } {
  const every = deps.every ?? globalEvery;
  const cancel = every(() => deps.service.runDueTasks(), deps.intervalMs);
  return { stop: cancel };
}
