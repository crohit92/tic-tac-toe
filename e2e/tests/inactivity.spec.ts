// Inactivity closure: both players disconnected (AC-15), both players idle (AC-16), and a room kept open
// while one player is away (AC-17). FR-48, FR-49, FR-51. All run in the "inactivity" project, whose
// server uses a short ROOM_INACTIVITY_MS (playwright.config.ts), so the limit is not waited out in real time (ENG-35).
import type { Page } from "@playwright/test";
import { createRoom, expect, joinRoom, test } from "./fixtures";
import { playMove, snapshot } from "./game";

const NO_ROOM = "No room found with this code.";

// Tries to join a room from a fresh page load and returns what the home screen shows: the rejection
// message, or "joined" when the room screen opens. Each load is a new socket with its own rate-limit budget.
async function joinResult(visitor: Page, code: string): Promise<string> {
  await visitor.goto("/");
  await visitor.getByLabel("Your name").fill("Cara");
  await visitor.getByLabel("Room code").fill(code);
  await visitor.getByRole("button", { name: "Join room" }).click();
  const rejected = visitor.getByRole("alert");
  const joined = visitor.getByRole("heading", { level: 1, name: `Room ${code}` });
  await expect(rejected.or(joined)).toBeVisible();
  return (await rejected.count()) > 0 ? ((await rejected.textContent()) ?? "") : "joined";
}

test.describe("idle room", () => {
  test("AC-16: a room with both players idle is closed on both screens, and its code is rejected", async ({
    players: { host, guest },
    browser,
  }) => {
    const code = await createRoom(host);
    await joinRoom(guest, code);

    // Neither player interacts from here on. The server sweep removes the room after the short limit,
    // which is longer than the default expect timeout, so these waits get their own budget.
    const closed = { timeout: 30_000 };
    await expect(host.page.getByRole("heading", { level: 1, name: "Room closed" })).toBeVisible(
      closed,
    );
    await expect(guest.page.getByRole("heading", { level: 1, name: "Room closed" })).toBeVisible(
      closed,
    );
    await expect(host.page.getByRole("status")).toHaveText(
      "This room was closed after 30 minutes of inactivity.",
    );
    await expect(host.page.getByRole("button", { name: "Return to home" })).toBeVisible();

    // The room is gone, so a new player cannot join with its code.
    const visitor = await browser.newContext();
    try {
      expect(await joinResult(await visitor.newPage(), code)).toBe(NO_ROOM);
    } finally {
      await visitor.close();
    }
  });
});

test.describe("both players disconnected", () => {
  test("AC-15: when both players are disconnected, the room is deleted and its code and saved sessions are refused", async ({
    players: { host, guest },
    browser,
  }) => {
    const code = await createRoom(host);
    await joinRoom(guest, code);

    // Both browsers close. Their sessions are kept in saved storage, as a browser keeps local storage.
    const hostSaved = await host.context.storageState();
    await host.context.close();
    await guest.context.close();

    // With nobody connected, the shortened limit runs from the last disconnect. Until the room is
    // deleted the code gives "This room is full"; afterwards it gives "No room found".
    const visitor = await browser.newContext();
    try {
      const page = await visitor.newPage();
      await expect
        .poll(() => joinResult(page, code), { timeout: 45_000, intervals: [1_000] })
        .toBe(NO_ROOM);
    } finally {
      await visitor.close();
    }

    // The returning host's saved session is refused too. The server deletes the removed room's
    // sessions (7.7), so resume answers SESSION_INVALID (7.4) and the app goes home. The room is not shown.
    const returned = await browser.newContext({ storageState: hostSaved });
    try {
      const page = await returned.newPage();
      await page.goto("/");
      await expect(
        page.getByRole("heading", { level: 1, name: "Tic-Tac-Toe Online" }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: `Room ${code}` })).toHaveCount(0);
    } finally {
      await returned.close();
    }
  });
});

test.describe("one player away", () => {
  test("AC-17: the room stays open while one player is away, and the away player can return and resume", async ({
    players,
    browser,
  }) => {
    const { host, guest } = players;
    const code = await createRoom(host);
    await joinRoom(guest, code);
    await playMove(players, 0);
    const boardBefore = (await snapshot(host.page)).cells;

    // The guest closes the browser. Its session is kept in the saved storage state.
    const saved = await guest.context.storageState();
    await guest.context.close();
    await expect(host.page.getByText(/waiting for Bob to reconnect/i)).toBeVisible();

    // The host keeps using the page. Pointer moves are real input, so the room's inactivity clock is
    // reset. The guest has been away for longer than the limit when this poll ends.
    const leftAt = Date.now();
    let step = 0;
    await expect
      .poll(
        async () => {
          step += 1;
          await host.page.mouse.move(100 + (step % 2) * 40, 100);
          return Date.now() - leftAt;
        },
        { timeout: 45_000, intervals: [500] },
      )
      .toBeGreaterThan(22_000);

    // The room is still open on the host's screen, and the guest is still away.
    await expect(host.page.getByRole("heading", { level: 1, name: `Room ${code}` })).toBeVisible();
    await expect(host.page.getByText(/waiting for Bob to reconnect/i)).toBeVisible();
    await expect(host.page.getByRole("heading", { level: 1, name: "Room closed" })).toHaveCount(0);

    // The guest returns with the saved session and resumes the same seat and board.
    const returned = await browser.newContext({ storageState: saved });
    try {
      const page = await returned.newPage();
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1, name: `Room ${code}` })).toBeVisible();
      await expect(host.page.getByText(/waiting for Bob to reconnect/i)).toHaveCount(0);
      await expect.poll(() => snapshot(page).then((s) => s.cells)).toEqual(boardBefore);
      await expect.poll(() => snapshot(host.page).then((s) => s.cells)).toEqual(boardBefore);
    } finally {
      await returned.close();
    }
  });
});
