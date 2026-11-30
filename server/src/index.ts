// Server bootstrap: serves Socket.IO on Bun. Rooms and game logic land with later work items.
import { createRealtime } from "./realtime";

const port = Number(process.env.PORT ?? 3000);
const realtime = createRealtime();

Bun.serve({
  port,
  // Must be greater than the engine's pingInterval (25 s by default), per the Bun engine article.
  idleTimeout: 30,
  fetch: (request, server) => realtime.fetch(request, server),
  websocket: { ...realtime.websocket },
});

console.log(`Socket.IO server running on Bun at http://localhost:${port}`);
