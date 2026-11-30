// Server configuration (ENG-53, build spec section 10, module architecture section 4).
// This is the only module, besides index.ts, that reads environment variables. It reads them once
// through loadConfig() and returns a typed object. Defaults live here. No secret is read or stored.

export interface Config {
  port: number;
  clientOrigin: string;
  roomInactivityMs: number;
  sweepIntervalMs: number;
  nextGameDelayMs: number;
  startDelayMs: number;
  joinRateLimit: number;
}

export type Env = Readonly<Record<string, string | undefined>>;

const DEFAULTS = {
  PORT: "3000",
  CLIENT_ORIGIN: "http://localhost:5173",
  ROOM_INACTIVITY_MS: "1800000",
  SWEEP_INTERVAL_MS: "10000",
  NEXT_GAME_DELAY_MS: "10000",
  START_DELAY_MS: "3000",
  JOIN_RATE_LIMIT: "10",
} as const;

// A blank value (for example `PORT=` in a .env file) means "use the default".
function read(env: Env, name: keyof typeof DEFAULTS): string {
  const value = env[name]?.trim();
  return value === undefined || value === "" ? DEFAULTS[name] : value;
}

// Parses a whole, non-negative number. The error names the variable but never echoes its value.
function readInt(
  env: Env,
  name: Exclude<keyof typeof DEFAULTS, "CLIENT_ORIGIN">,
  min: number,
): number {
  const raw = read(env, name);
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min) {
    throw new Error(`${name} must be an integer of at least ${min}`);
  }
  return value;
}

// CLIENT_ORIGIN is "*" (development only, build spec section 9) or one http or https origin.
// A value with a path is reduced to its origin, so the CORS check compares like with like.
// The error names the variable but never echoes its value.
function readOrigin(env: Env): string {
  const raw = read(env, "CLIENT_ORIGIN");
  if (raw === "*") return raw;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('CLIENT_ORIGIN must be "*" or an http or https origin');
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error('CLIENT_ORIGIN must be "*" or an http or https origin');
  }
  return url.origin;
}

export function loadConfig(env: Env = process.env): Config {
  const port = readInt(env, "PORT", 1);
  if (port > 65535) throw new Error("PORT must be between 1 and 65535");

  return {
    port,
    clientOrigin: readOrigin(env),
    roomInactivityMs: readInt(env, "ROOM_INACTIVITY_MS", 1),
    sweepIntervalMs: readInt(env, "SWEEP_INTERVAL_MS", 1),
    nextGameDelayMs: readInt(env, "NEXT_GAME_DELAY_MS", 0),
    startDelayMs: readInt(env, "START_DELAY_MS", 0),
    joinRateLimit: readInt(env, "JOIN_RATE_LIMIT", 1),
  };
}
