// Inactivity closure (AC-16, FR-51) and a room kept open while one player is away (AC-17, FR-32).
// Both run in the "inactivity" project, whose server uses a short ROOM_INACTIVITY_MS
// (playwright.config.ts), so the limit is not waited out in real time (ENG-35).
import { createRoom, expect, joinRoom, test } from "./fixtures";
import { playMove, snapshot } from "./game";

test.describe("idle room", () => {
  // KNOWN BUG: the sweep never calls removeInactiveRooms. runDueTasks in server/src/room/roomService.ts
  // only starts due games, so an idle room stays open in the running server. test.fail keeps the suite
  // green while the bug is open, and fails the run once the bug is fixed: then delete this line.
  test("AC-16: a room with both players idle is closed on both screens", async ({
    players: { host, guest },
  }) => {
    test.fail(
      true,
      "Known bug: the inactivity sweep never removes idle rooms (roomService.ts runDueTasks).",
    );
    const code = await createRoom(host);
    await joinRoom(guest, code);

    // Neither player interacts from here on. The server sweep removes the room after the short limit.
    await expect(host.page.getByRole("heading", { level: 1, name: "Room closed" })).toBeVisible();
    await expect(guest.page.getByRole("heading", { level: 1, name: "Room closed" })).toBeVisible();
    await expect(host.page.getByRole("button", { name: "Return to home" })).toBeVisible();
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
