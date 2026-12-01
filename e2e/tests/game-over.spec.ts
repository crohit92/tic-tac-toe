// A finished game on both screens: the win (AC-07) and the automatic next game (AC-09).
import { createRoom, expect, joinRoom, test } from "./fixtures";
import { cell, playMove, winTopRow } from "./game";

test.describe("a finished game", () => {
  test("AC-07: three in a row is announced on both screens, the winning cells are highlighted, and the winner's score goes up by one", async ({
    players,
  }) => {
    const { host, guest } = players;
    const code = await createRoom(host);
    await joinRoom(guest, code);

    const winner = await winTopRow(players);
    const loser = winner === host ? guest : host;

    for (const screen of [winner, loser]) {
      // Both screens name the winner in the banner.
      await expect(screen.page.getByText(`${winner.name} wins!`, { exact: true })).toBeVisible();

      // The three winning cells are highlighted, and the cells are labelled as winning.
      await expect(screen.page.getByRole("button", { name: /, winning cell$/ })).toHaveCount(3);
      for (const index of [0, 1, 2]) {
        await expect(cell(screen.page, index)).toHaveAttribute("data-winning", "true");
      }

      // The winner's panel shows one more win. The loser's panel shows none.
      await expect(screen.page.getByLabel(`${winner.name} panel`)).toContainText("1 win");
      await expect(screen.page.getByLabel(`${loser.name} panel`)).toContainText("0 wins");
    }
  });

  test("AC-09: a 10-second countdown appears on both screens, a new board starts automatically, and the first move alternates", async ({
    players,
  }) => {
    const { host, guest } = players;
    const code = await createRoom(host);
    await joinRoom(guest, code);

    // Game 1 starts with X (the first mover), so the winner is the player who moves first here.
    await winTopRow(players);

    for (const screen of [host, guest]) {
      await expect(screen.page.getByText(/^Next game in (10|9)…$/)).toBeVisible();
    }

    // The new board starts by itself: nine empty cells on both screens, with no click.
    for (const screen of [host, guest]) {
      await expect(screen.page.getByRole("button", { name: /, empty$/ })).toHaveCount(9, {
        timeout: 15_000,
      });
    }

    // Game 2 starts with O, so the turn banner names O on both screens.
    await expect(host.page.getByText(/turn \(O\)$/)).toBeVisible();
    await expect(guest.page.getByText(/turn \(O\)$/)).toBeVisible();

    // The player with O moves first in game 2, and the move shows on both screens.
    expect(await playMove(players, 4)).toBe("O");
  });
});
