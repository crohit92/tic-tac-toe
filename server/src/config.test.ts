// Unit tests for server configuration (ENG-53, build spec section 10).
// The env object is passed in, so the tests never read the real process environment (ENG-13).
import { describe, expect, test } from "bun:test";
import { loadConfig } from "./config";

describe("loadConfig (ENG-53)", () => {
  test("uses the documented defaults when no variable is set", () => {
    expect(loadConfig({})).toEqual({
      port: 3000,
      clientOrigin: "http://localhost:5173",
      roomInactivityMs: 1_800_000,
      sweepIntervalMs: 10_000,
      nextGameDelayMs: 10_000,
      startDelayMs: 3_000,
      joinRateLimit: 10,
    });
  });

  test("blank values (as in a copied .env.example) fall back to the defaults", () => {
    expect(loadConfig({ PORT: "", CLIENT_ORIGIN: "  ", START_DELAY_MS: "" }).port).toBe(3000);
    expect(loadConfig({ CLIENT_ORIGIN: "" }).clientOrigin).toBe("http://localhost:5173");
    expect(loadConfig({ START_DELAY_MS: "" }).startDelayMs).toBe(3_000);
  });

  test("reads each value from the environment it is given", () => {
    const config = loadConfig({
      PORT: "8080",
      CLIENT_ORIGIN: "https://play.example.test",
      ROOM_INACTIVITY_MS: "60000",
      SWEEP_INTERVAL_MS: "500",
      NEXT_GAME_DELAY_MS: "0",
      START_DELAY_MS: "1",
      JOIN_RATE_LIMIT: "3",
    });
    expect(config).toEqual({
      port: 8080,
      clientOrigin: "https://play.example.test",
      roomInactivityMs: 60_000,
      sweepIntervalMs: 500,
      nextGameDelayMs: 0,
      startDelayMs: 1,
      joinRateLimit: 3,
    });
  });

  test("rejects a port that is not a number, naming the variable", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow("PORT must be an integer");
    expect(() => loadConfig({ PORT: "12.5" })).toThrow("PORT must be an integer");
  });

  test("rejects a port outside 1 to 65535", () => {
    expect(() => loadConfig({ PORT: "0" })).toThrow("PORT must be an integer of at least 1");
    expect(() => loadConfig({ PORT: "70000" })).toThrow("PORT must be between 1 and 65535");
  });

  test("rejects a negative or non-integer timeout", () => {
    expect(() => loadConfig({ START_DELAY_MS: "-1" })).toThrow("START_DELAY_MS must be an integer");
    expect(() => loadConfig({ ROOM_INACTIVITY_MS: "1e6" })).toThrow(
      "ROOM_INACTIVITY_MS must be an integer",
    );
  });

  test("accepts * or an http(s) origin, reduced to the origin", () => {
    expect(loadConfig({ CLIENT_ORIGIN: "*" }).clientOrigin).toBe("*");
    expect(loadConfig({ CLIENT_ORIGIN: "http://localhost:5173/" }).clientOrigin).toBe(
      "http://localhost:5173",
    );
  });

  test("rejects a CLIENT_ORIGIN that is not * or an http(s) origin, without echoing it", () => {
    const bad = "ftp://not-allowed.example.test";
    expect(() => loadConfig({ CLIENT_ORIGIN: bad })).toThrow("CLIENT_ORIGIN must be");
    expect(() => loadConfig({ CLIENT_ORIGIN: "not a url" })).toThrow("CLIENT_ORIGIN must be");
    try {
      loadConfig({ CLIENT_ORIGIN: bad });
    } catch (error) {
      expect((error as Error).message).not.toContain(bad);
    }
  });

  test("an error message names the variable but does not echo its value", () => {
    try {
      loadConfig({ JOIN_RATE_LIMIT: "not-a-number-secret-value" });
      throw new Error("expected loadConfig to throw");
    } catch (error) {
      expect((error as Error).message).toContain("JOIN_RATE_LIMIT");
      expect((error as Error).message).not.toContain("not-a-number-secret-value");
    }
  });
});
