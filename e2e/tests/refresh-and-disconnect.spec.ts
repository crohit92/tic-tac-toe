// A refresh (AC-11) and a closed browser (AC-12) during a game, seen from both screens.
import { createRoom, expect, joinRoom, test } from "./fixtures";
import { playMove, snapshot, winTopRow } from "./game";

test.describe("mid-game refresh and disconnect", () => {
  test("AC-11: a refreshed player returns to the same seat, the same board and the same scores", async ({
    players,
  }) => {
    const { host, guest } = players;
    const code = await createRoom(host);
    await joinRoom(guest, code);

    // Game 1 is won, so the scores are not zero, and game 2 has one move on the board.
    await winTopRow(players);
    await expect(host.page.getByText(/turn \(O\)$/)).toBeVisible({ timeout: 15_000 });
    await playMove(players, 4);

    const before = await snapshot(guest.page);
    expect(before.panels.join(" ")).toContain("1 win");

    await guest.page.reload();

    // The guest's screen is the same as before the refresh: seat, board, scores and turn.
    await expect(guest.page.getByRole("heading", { level: 1, name: `Room ${code}` })).toBeVisible();
    await expect.poll(() => snapshot(guest.page)).toEqual(before);

    // The host's screen shows the same board and scores once the guest is back.
    await expect.poll(() => snapshot(host.page).then((s) => s.cells)).toEqual(before.cells);
    await expect(host.page.getByText(/Paused/)).toHaveCount(0);
  });

  test("AC-12: when a player closes the browser, the other screen waits for them, and the board stays the same until they return", async ({
    players,
    browser,
  }) => {
    const { host, guest } = players;
    const code = await createRoom(host);
    await joinRoom(guest, code);

    await playMove(players, 0);
    await playMove(players, 4);
    const boardBefore = (await snapshot(host.page)).cells;

    // The guest closes the browser. Its session is kept in the saved storage state, as a browser
    // keeps its local storage between visits.
    const saved = await guest.context.storageState();
    await guest.context.close();

    // The host's screen waits for the guest, and the board does not change.
    await expect(host.page.getByText(/waiting for Bob to reconnect/i)).toBeVisible();
    expect((await snapshot(host.page)).cells).toEqual(boardBefore);

    // The guest opens the app again in a new browser context with the saved session.
    const returned = await browser.newContext({ storageState: saved });
    try {
      const page = await returned.newPage();
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1, name: `Room ${code}` })).toBeVisible();

      // Both screens are back in play, with the same board.
      await expect(host.page.getByText(/waiting for Bob to reconnect/i)).toHaveCount(0);
      await expect(host.page.getByText(/turn \(/)).toBeVisible();
      await expect.poll(() => snapshot(page).then((s) => s.cells)).toEqual(boardBefore);
      await expect.poll(() => snapshot(host.page).then((s) => s.cells)).toEqual(boardBefore);
    } finally {
      await returned.close();
    }
  });
});
