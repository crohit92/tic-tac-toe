// M1 risk check (build spec section 12 and 13): Socket.IO runs on Bun via the Bun engine.
// A real Bun server accepts a socket.io-client connection and answers the health-check event.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { io as connect, type Socket } from "socket.io-client";
import { createRealtime, HEALTH_CHECK_EVENT, type HealthCheckResponse } from "../../src/realtime";

let server: ReturnType<typeof Bun.serve>;
let client: Socket | undefined;

beforeEach(() => {
  const realtime = createRealtime();
  // Port 0 asks the OS for a free port, so tests never share one.
  server = Bun.serve({
    port: 0,
    idleTimeout: 30,
    fetch: (request, server) => realtime.fetch(request, server),
    websocket: { ...realtime.websocket },
  });
});

afterEach(async () => {
  client?.disconnect();
  client = undefined;
  await server.stop(true);
});

function baseUrl(): string {
  return `http://localhost:${server.port}`;
}

describe("Socket.IO on Bun (M1)", () => {
  test("accepts a socket.io-client connection", async () => {
    client = connect(baseUrl(), { transports: ["websocket"], reconnection: false });
    await new Promise<void>((resolve, reject) => {
      client?.once("connect", () => resolve());
      client?.once("connect_error", reject);
    });
    expect(client.connected).toBe(true);
  });

  test("health-check event returns an acknowledgement", async () => {
    client = connect(baseUrl(), { transports: ["websocket"], reconnection: false });
    await new Promise<void>((resolve, reject) => {
      client?.once("connect", () => resolve());
      client?.once("connect_error", reject);
    });

    const response: unknown = await client.timeout(5000).emitWithAck(HEALTH_CHECK_EVENT);
    expect(response as HealthCheckResponse).toEqual({ status: "ok", runtime: "bun" });
  });

  test("paths other than the Socket.IO path return 404", async () => {
    const res = await fetch(`${baseUrl()}/not-socket`);
    expect(res.status).toBe(404);
  });
});
