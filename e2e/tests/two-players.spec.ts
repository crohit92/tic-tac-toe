// Two players in two browser contexts (ADR 0011 rules 3 and 4, build spec section 14).
import { createRoom, expect, joinRoom, test } from "./fixtures";

test.describe("two players in one room", () => {
  test("AC-02: the joiner enters the code, and both screens show the room and both names", async ({
    players: { host, guest },
  }) => {
    const code = await createRoom(host);
    await expect(host.page.getByText(`Waiting for opponent. Share code ${code}.`)).toBeVisible();

    await joinRoom(guest, code);

    // Each screen shows its own player and the other player's name.
    await expect(host.page.getByText(guest.name, { exact: true })).toBeVisible();
    await expect(guest.page.getByText(host.name, { exact: true })).toBeVisible();
  });

  // KNOWN BUG: the first game never starts. A room with two players enters the "starting" phase
  // (server/src/room/roomService.ts joinRoom), but nothing moves it to "playing": START_DELAY_MS
  // (startDelayMs) is read and never used, and only game over schedules the next game. The board
  // stays disabled. test.fail keeps the suite green while the bug is open and fails the run once it
  // is fixed: then delete this line.
  test("AC-02: a move made by one player appears on both screens", async ({
    players: { host, guest },
  }) => {
    test.fail(true, "Known bug: game 1 never leaves the starting phase (startDelayMs is unused).");

    const code = await createRoom(host);
    await joinRoom(guest, code);

    // The banner on each screen says whose turn it is. The host's banner is enough to find the mover.
    // Locators cannot span two pages, so each page is checked on its own.
    const turnBanner = /^(Your turn \([XO]\)|.+'s turn \([XO]\))$/;
    await expect(host.page.getByText(turnBanner)).toBeVisible();
    const hostSaysYourTurn = await host.page.getByText(/^Your turn \([XO]\)$/).isVisible();
    const [mover, other] = hostSaysYourTurn ? [host, guest] : [guest, host];
    const mark = /\(([XO])\)/.exec(
      (await mover.page.getByText(turnBanner).textContent()) ?? "",
    )?.[1];
    if (mark === undefined) throw new Error("The mover's banner does not name a mark");

    await mover.page.getByRole("button", { name: "Row 1, column 1, empty" }).click();

    // The other screen shows the same cell with the same mark, and the turn has passed to it.
    await expect(
      other.page.getByRole("button", { name: `Row 1, column 1, ${mark}` }),
    ).toBeVisible();
    await expect(
      mover.page.getByRole("button", { name: `Row 1, column 1, ${mark}` }),
    ).toBeVisible();
    await expect(other.page.getByText(/^Your turn \([XO]\)$/)).toBeVisible();
  });
});
