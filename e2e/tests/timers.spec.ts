// Timers on screen (AC-18, FR-41 to FR-45). Each player's time and the total update every second, agree
// on both screens within one second, and do not count while a player is disconnected. Runs in the
// default two-players project, so the room is not closed while the timers are checked.
import type { Page } from "@playwright/test";
import { createRoom, expect, joinRoom, test } from "./fixtures";

// "01:02:03" or "12:34" to whole seconds.
function toSeconds(clock: string): number {
  return clock.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

// The time shown in a player's panel, in seconds.
async function panelSeconds(page: Page, name: string): Promise<number> {
  const text = (await page.getByRole("region", { name: `${name} panel` }).textContent()) ?? "";
  const match = /Time: (\d+(?::\d+)*)/.exec(text);
  if (match?.[1] === undefined) throw new Error(`No time in ${name}'s panel: ${text}`);
  return toSeconds(match[1]);
}

// The total time shown in the room header, in seconds.
async function totalSeconds(page: Page): Promise<number> {
  const text = (await page.getByText(/^Total time: /).textContent()) ?? "";
  const match = /Total time: (\d+(?::\d+)*)/.exec(text);
  if (match?.[1] === undefined) throw new Error(`No total time: ${text}`);
  return toSeconds(match[1]);
}

test.describe("timers", () => {
  test("AC-18: both screens show each player's time and the total, which matches the sum within one second", async ({
    players: { host, guest },
  }) => {
    const code = await createRoom(host);
    await joinRoom(guest, code);

    // Both clocks run while both players are connected. Wait until the host's own clock has moved.
    await expect
      .poll(() => panelSeconds(host.page, host.name), { timeout: 15_000, intervals: [500] })
      .toBeGreaterThanOrEqual(2);

    for (const page of [host.page, guest.page]) {
      const hostTime = await panelSeconds(page, host.name);
      const guestTime = await panelSeconds(page, guest.name);
      const total = await totalSeconds(page);
      expect(Math.abs(total - (hostTime + guestTime))).toBeLessThanOrEqual(1);
    }

    // The two screens agree on each player's time within one second.
    for (const name of [host.name, guest.name]) {
      const onHost = await panelSeconds(host.page, name);
      const onGuest = await panelSeconds(guest.page, name);
      expect(Math.abs(onHost - onGuest)).toBeLessThanOrEqual(1);
    }
  });

  test("AC-18: a disconnected player's time stops while away and continues from the same total when they return", async ({
    players,
    browser,
  }) => {
    const { host, guest } = players;
    const code = await createRoom(host);
    await joinRoom(guest, code);

    // The guest closes the browser. The host's screen shows the guest's clock as stopped.
    const saved = await guest.context.storageState();
    await guest.context.close();
    await expect(host.page.getByText(/waiting for Bob to reconnect/i)).toBeVisible();
    const awayAt = await panelSeconds(host.page, guest.name);

    // While the guest is away, the host's own clock keeps running (poll until it has moved on by two
    // seconds), and the guest's time on screen does not change.
    const hostAtAway = await panelSeconds(host.page, host.name);
    await expect
      .poll(() => panelSeconds(host.page, host.name), { timeout: 15_000, intervals: [500] })
      .toBeGreaterThanOrEqual(hostAtAway + 2);
    expect(await panelSeconds(host.page, guest.name)).toBe(awayAt);

    // The guest returns with the saved session. Their clock resumes from the same total.
    const returned = await browser.newContext({ storageState: saved });
    try {
      const page = await returned.newPage();
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1, name: `Room ${code}` })).toBeVisible();
      await expect
        .poll(() => panelSeconds(host.page, guest.name), { timeout: 15_000, intervals: [500] })
        .toBeGreaterThan(awayAt);
      expect(await panelSeconds(host.page, guest.name)).toBeGreaterThanOrEqual(awayAt);
    } finally {
      await returned.close();
    }
  });
});
