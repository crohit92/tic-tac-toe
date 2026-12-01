// Shared fixtures for the two-player tests (ADR 0011 rule 3, ENG-32).
// Each test gets two separate browser contexts, one per player. A context has its own storage,
// cookies and socket connection, so the two players cannot share a session.
import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

export interface Player {
  name: string;
  context: BrowserContext;
  page: Page;
}

export interface Players {
  host: Player;
  guest: Player;
}

// Room codes are 6 characters from a 32-character alphabet (ROOM_CODE_PATTERN in shared/src/protocol.ts).
const ROOM_HEADING = /^Room ([A-HJ-NP-Z2-9]{6})$/;

export const test = base.extend<{ players: Players }>({
  players: async ({ browser }, use) => {
    const host = await newPlayer(browser, "Alice");
    const guest = await newPlayer(browser, "Bob");
    try {
      await use({ host, guest });
    } finally {
      // Close both contexts even when the test failed, so no connection outlives the test.
      await Promise.all([host.context.close(), guest.context.close()]);
    }
  },
});

async function newPlayer(browser: Browser, name: string): Promise<Player> {
  const context = await browser.newContext();
  const page = await context.newPage();
  return { name, context, page };
}

// Creates a room as the host from the home screen and returns its code once the room screen shows.
export async function createRoom(host: Player): Promise<string> {
  await host.page.goto("/");
  await host.page.getByLabel("Your name").fill(host.name);
  await host.page.getByRole("button", { name: "Create room" }).click();
  const heading = host.page.getByRole("heading", { level: 1, name: ROOM_HEADING });
  await expect(heading).toBeVisible();
  const match = ROOM_HEADING.exec((await heading.textContent()) ?? "");
  if (match === null || match[1] === undefined) throw new Error("Room heading has no code");
  return match[1];
}

// Joins a room as the guest with the code from the host's screen. Waits until the room screen shows.
export async function joinRoom(guest: Player, code: string): Promise<void> {
  await guest.page.goto("/");
  await guest.page.getByLabel("Your name").fill(guest.name);
  await guest.page.getByLabel("Room code").fill(code);
  await guest.page.getByRole("button", { name: "Join room" }).click();
  await expect(guest.page.getByRole("heading", { level: 1, name: `Room ${code}` })).toBeVisible();
}

export { expect };
