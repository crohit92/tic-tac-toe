// Server bootstrap (composition root, module architecture 2.2): the only place that builds the
// concrete store, service, limiter and sweep, and reads the clock and the random source.
import { loadConfig, type Config } from "./config";
import { createRoomService, type RoomService } from "./room/roomService";
import { createRoomStore } from "./room/roomStore";
import { startSweep } from "./room/sweep";
import { createRealtime } from "./realtime";
import { createRoomEvents, registerHandlers } from "./socket/handlers";
import { createRateLimiter } from "./socket/rateLimit";

// Uniform random integer in 0 .. max - 1, from the Web Crypto API (Bun provides it globally).
// Values above the largest multiple of max are rejected, so no result is favoured.
function randomBelow(max: number): number {
  const range = 0x1_0000_0000;
  const limit = range - (range % max);
  for (;;) {
    const sample = new Uint32Array(1);
    crypto.getRandomValues(sample);
    const value = sample[0]!;
    if (value < limit) return value % max;
  }
}

// 32 random bytes, base64url without padding (SESSION_TOKEN_PATTERN in shared/protocol.ts).
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Buffer.from(bytes).toString("base64url");
}

// Invalid configuration stops startup before anything is created, with one line that names the
// variable and the rule. The raw value is never printed.
let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error(`Invalid configuration: ${(error as Error).message}`);
  process.exit(1);
}
const port = config.port;

// The built client, two levels below the repository root in both development and production
// (server/src and server/dist). The server serves it, so a missing build stops startup here.
const CLIENT_DIST = `${import.meta.dir}/../../client/dist`;
if (!(await Bun.file(`${CLIENT_DIST}/index.html`).exists())) {
  console.error("The client is not built. Run `bun run build` first.");
  process.exit(1);
}

const realtime = createRealtime({ clientOrigin: config.clientOrigin, clientDist: CLIENT_DIST });

// The events are built before the service that publishes them, so they read `service` lazily.
const events = createRoomEvents(realtime.io, () => service);

const service: RoomService = createRoomService({
  store: createRoomStore(),
  now: () => Date.now(),
  randomInt: randomBelow,
  randomToken,
  schedule: (job, delayMs) => {
    setTimeout(job, delayMs);
  },
  events,
  config: {
    roomInactivityMs: config.roomInactivityMs,
    nextGameDelayMs: config.nextGameDelayMs,
    startDelayMs: config.startDelayMs,
  },
});

registerHandlers(realtime.io, {
  service,
  limiter: createRateLimiter({ now: () => Date.now(), joinLimit: config.joinRateLimit }),
  events,
});
startSweep({ service, intervalMs: config.sweepIntervalMs });

Bun.serve({
  port,
  // Must be greater than the engine's pingInterval (25 s by default), per the Bun engine article.
  idleTimeout: 30,
  fetch: (request, server) => realtime.fetch(request, server),
  websocket: { ...realtime.websocket },
});

console.log(`Tic-Tac-Toe running at http://localhost:${port}`);
