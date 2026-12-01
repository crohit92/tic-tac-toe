// The shared package's entry point re-exports the wire contract (build spec 4.1). Client and server
// import it, so a missing re-export would break both at build time. This checks the exports exist.
import { describe, expect, test } from "bun:test";
import * as shared from "./index";

describe("shared entry point", () => {
  test("re-exports the event names, error codes and schemas that client and server import", () => {
    expect(shared.CLIENT_EVENT.ROOM_CREATE).toBe("room:create");
    expect(shared.SERVER_EVENT.ROOM_STATE).toBe("room:state");
    expect(shared.ERROR_CODES).toContain("NOT_YOUR_TURN");
    expect(shared.MovePayloadSchema.safeParse({ index: 0 }).success).toBe(true);
  });
});
