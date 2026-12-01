// Unit tests for the periodic sweep (build spec 7.7 and 7.5; module architecture 4.5; ADR 0003).
// The interval is replaced by a fake that keeps the job and lets the test run one tick by hand,
// so nothing waits for real time (ENG-13).
import { describe, expect, mock, test } from "bun:test";
import { startSweep } from "./sweep";

describe("startSweep", () => {
  test("registers one job at the configured interval, and each tick runs the due tasks", () => {
    const registrations: { job: () => void; intervalMs: number }[] = [];
    const every = mock((job: () => void, intervalMs: number) => {
      registrations.push({ job, intervalMs });
      return () => undefined;
    });
    const runDueTasks = mock(() => undefined);

    startSweep({ service: { runDueTasks }, intervalMs: 500, every });

    expect(every).toHaveBeenCalledTimes(1);
    expect(registrations[0]?.intervalMs).toBe(500);
    expect(runDueTasks).not.toHaveBeenCalled();

    registrations[0]!.job();
    registrations[0]!.job();
    expect(runDueTasks).toHaveBeenCalledTimes(2);
  });

  test("stop cancels the registered job", () => {
    const cancelled = mock(() => undefined);
    const every = mock(() => cancelled);

    const sweep = startSweep({
      service: { runDueTasks: () => undefined },
      intervalMs: 500,
      every,
    });
    expect(cancelled).not.toHaveBeenCalled();

    sweep.stop();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  test("without an injected interval it uses the global timer, which stop cancels at once", () => {
    // A long interval, stopped straight away: the job never runs, so the test does not wait.
    const sweep = startSweep({
      service: { runDueTasks: () => undefined },
      intervalMs: 60_000,
    });
    expect(() => sweep.stop()).not.toThrow();
  });
});
