// Game helpers for the two-player tests. Each helper reads what the two screens show, so a test
// checks both players' screens without assuming which seat holds which mark (D1: marks are random).
import { expect, type Page } from "@playwright/test";
import type { Player, Players } from "./fixtures";

// The banner says "Your turn (X)" on the mover's screen and "<name>'s turn (X)" on the other one.
const YOUR_TURN = /^Your turn \([XO]\)$/;

// The player whose turn it is. Waits until exactly one screen says "Your turn". Null while the two
// screens disagree, so a caller can poll until the turn has settled.
async function moverOrNull(players: Players): Promise<Player | null> {
  const hostSaysYours = (await players.host.page.getByText(YOUR_TURN).count()) > 0;
  const guestSaysYours = (await players.guest.page.getByText(YOUR_TURN).count()) > 0;
  if (hostSaysYours === guestSaysYours) return null;
  return hostSaysYours ? players.host : players.guest;
}

// Waits until the turn has settled on one player, then returns that player.
export async function currentMover(players: Players): Promise<Player> {
  await expect.poll(() => moverOrNull(players)).not.toBeNull();
  const mover = await moverOrNull(players);
  if (mover === null) throw new Error("No mover after the turn settled");
  return mover;
}

// The accessible name of one board cell, matched by its position (prefix only, so a winning cell
// with its ", winning cell" suffix still matches).
export function cell(page: Page, index: number) {
  const row = Math.floor(index / 3) + 1;
  const column = (index % 3) + 1;
  return page.getByRole("button", { name: `Row ${row}, column ${column}, ` });
}

// Plays one move by whoever's turn it is. Waits until the other screen shows the same mark, so the
// next move never starts from a stale screen. Returns the mark that was placed.
export async function playMove(players: Players, index: number): Promise<"X" | "O"> {
  const mover = await currentMover(players);
  const other = mover === players.host ? players.guest : players.host;
  const banner = (await mover.page.getByText(YOUR_TURN).textContent()) ?? "";
  const mark = /\(([XO])\)/.exec(banner)?.[1];
  if (mark !== "X" && mark !== "O") throw new Error(`The mover's banner has no mark: ${banner}`);

  await cell(mover.page, index).click();

  // The winning move's cell also says "winning cell", so that suffix is allowed.
  const row = Math.floor(index / 3) + 1;
  const column = (index % 3) + 1;
  const placed = new RegExp(`^Row ${row}, column ${column}, ${mark}(, winning cell)?$`);
  await expect(cell(mover.page, index)).toHaveAccessibleName(placed);
  await expect(cell(other.page, index)).toHaveAccessibleName(placed);
  return mark;
}

// Wins game 1 (or any game) on the top row: the player who moves first holds the first two X and
// the winning third. Returns the winner, the player whose mark is X in game 1.
export async function winTopRow(players: Players): Promise<Player> {
  const winner = await currentMover(players);
  for (const index of [0, 3, 1, 4, 2]) {
    await playMove(players, index);
  }
  return winner;
}

// What one screen shows: the heading, each cell's accessible name, the turn banner and each panel.
export interface Snapshot {
  heading: string | null;
  cells: (string | null)[];
  banner: string | null;
  panels: (string | null)[];
}

export async function snapshot(page: Page): Promise<Snapshot> {
  return {
    heading: await page.getByRole("heading", { level: 1 }).textContent(),
    cells: await page
      .getByRole("group", { name: "Board" })
      .getByRole("button")
      .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label"))),
    // The turn banner is the div status region. The Copy code confirmation is a span with the same role.
    banner: await page.locator('div[role="status"][aria-live="polite"]').textContent(),
    panels: await page.getByLabel(/ panel$/).allTextContents(),
  };
}
