// Real-time transport on Bun, using the Bun engine (ADR 0001, build spec section 2).
// Setup follows https://socket.io/blog/bun-engine/ : Socket.IO is bound to the
// low-level engine, and the engine's handlers are passed to Bun.serve.
// This module is also the HTTP front door: it serves the built client (NFR-11, build spec 11), so
// the app runs as one process on one port.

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
  // Absolute path of the built client (client/dist). When it is set, the built files are served.
  clientDist?: string;
}

const APP_SHELL = "/index.html";
const IMMUTABLE_PREFIX = "/assets/"; // Vite writes content-hashed file names here.

// A path may not climb out of the client folder: no "." or ".." segment, and no backslash or NUL.
function isSafePath(requested: string): boolean {
  if (requested.includes("\\") || requested.includes("\0")) return false;
  return !requested.split("/").some((segment) => segment === "." || segment === "..");
}

// Serves one file from `root` for a GET or HEAD request. Returns null when no file applies, so the
// caller answers 404. Paths with no extension are screens of the single-page app and get the shell.
export async function serveStatic(root: string, request: Request): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  let requested: string;
  try {
    requested = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return null;
  }
  if (!isSafePath(requested)) return null;

  let file = Bun.file(`${root}${requested}`);
  let isShell = false;
  if (requested === "/" || !(await file.exists())) {
    const lastSegment = requested.split("/").pop() ?? "";
    if (requested !== "/" && lastSegment.includes(".")) return null;
    file = Bun.file(`${root}${APP_SHELL}`);
    isShell = true;
  }
  if (!(await file.exists())) return null;

  const immutable = !isShell && requested.startsWith(IMMUTABLE_PREFIX);
  return new Response(request.method === "HEAD" ? null : file, {
    headers: {
      "Content-Type": file.type,
      "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    },
  });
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
    // Socket.IO traffic goes to the engine. Other GET and HEAD requests try the built client.
    // Anything else is a 404.
    async fetch(req: Request, server: Bun.Server<unknown>): Promise<Response> {
      if (new URL(req.url).pathname === SOCKET_PATH) {
        return engine.handleRequest(req, server);
      }
      if (options.clientDist !== undefined) {
        const asset = await serveStatic(options.clientDist, req);
        if (asset) return asset;
      }
      return new Response("Not found", { status: 404 });
    },
  };
}
