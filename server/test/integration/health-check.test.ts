// M1 risk check (build spec section 12 and 13): Socket.IO runs on Bun via the Bun engine.
// A real Bun server accepts a socket.io-client connection and answers the health-check event.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { io as connect, type Socket } from "socket.io-client";
import { createRealtime, HEALTH_CHECK_EVENT, type HealthCheckResponse } from "../../src/realtime";

let server: ReturnType<typeof Bun.serve>;
let client: Socket | undefined;

// The CLIENT_ORIGIN value the server is configured with (build spec section 10).
const ALLOWED_ORIGIN = "http://localhost:5173";

beforeEach(() => {
  const realtime = createRealtime({ clientOrigin: ALLOWED_ORIGIN });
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

  test("CORS allows only the configured CLIENT_ORIGIN", async () => {
    const polling = `${baseUrl()}/socket.io/?EIO=4&transport=polling`;

    const allowed = await fetch(polling, { headers: { Origin: ALLOWED_ORIGIN } });
    expect(allowed.headers.get("access-control-allow-origin")).toBe(ALLOWED_ORIGIN);

    const other = await fetch(polling, { headers: { Origin: "https://other.example.test" } });
    expect(other.headers.get("access-control-allow-origin")).not.toBe("https://other.example.test");
  });
});
