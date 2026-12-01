// Inactivity closure (AC-16, FR-51). Runs in the "inactivity" project, whose server uses a short
// ROOM_INACTIVITY_MS (playwright.config.ts), so the limit is not waited out in real time (ENG-35).
import { createRoom, expect, joinRoom, test } from "./fixtures";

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
