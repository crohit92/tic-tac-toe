// Real-time transport on Bun, using the Bun engine (ADR 0001, build spec section 2).
// Setup follows https://socket.io/blog/bun-engine/ : Socket.IO is bound to the
// low-level engine, and the engine's handlers are passed to Bun.serve.

import { Server as Engine } from "@socket.io/bun-engine";
import { Server } from "socket.io";

export const SOCKET_PATH = "/socket.io/";
export const HEALTH_CHECK_EVENT = "health:check";

export interface HealthCheckResponse {
  status: "ok";
  runtime: "bun";
}

export interface RealtimeOptions {
  // Origin allowed for cross-origin requests (CLIENT_ORIGIN, build spec section 10), or "*".
  clientOrigin: string;
}

export function createRealtime(options: RealtimeOptions) {
  const io = new Server();
  const engine = new Engine({ path: SOCKET_PATH, cors: { origin: options.clientOrigin } });
  io.bind(engine);

  io.on("connection", (socket) => {
    socket.on(HEALTH_CHECK_EVENT, (ack: (response: HealthCheckResponse) => void) => {
      if (typeof ack === "function") {
        ack({ status: "ok", runtime: "bun" });
      }
    });
  });

  const { websocket } = engine.handler();

  return {
    io,
    websocket,
    // Socket.IO traffic goes to the engine; any other path is a 404.
    fetch(req: Request, server: Bun.Server<unknown>): Promise<Response> | Response {
      if (new URL(req.url).pathname === SOCKET_PATH) {
        return engine.handleRequest(req, server);
      }
      return new Response("Not found", { status: 404 });
    },
  };
}
