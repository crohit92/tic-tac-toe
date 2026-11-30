// Unit tests for display name rules (A10).
import { describe, expect, test } from "bun:test";
import { normaliseName } from "./names";

describe("normaliseName (A10)", () => {
  test("trims leading and trailing spaces", () => {
    expect(normaliseName("  Ann \t")).toEqual({ ok: true, name: "Ann" });
  });

  test("keeps spaces inside the name", () => {
    expect(normaliseName(" Ann Lee ")).toEqual({ ok: true, name: "Ann Lee" });
  });

  test("accepts 1 character and exactly 20 characters", () => {
    expect(normaliseName("A")).toEqual({ ok: true, name: "A" });
    expect(normaliseName("A".repeat(20))).toEqual({ ok: true, name: "A".repeat(20) });
  });

  test("rejects an empty name", () => {
    expect(normaliseName("")).toEqual({ ok: false, error: "INVALID_NAME" });
  });

  test("rejects a whitespace-only name", () => {
    expect(normaliseName(" \t ")).toEqual({ ok: false, error: "INVALID_NAME" });
  });

  test("rejects 21 characters", () => {
    expect(normaliseName("A".repeat(21))).toEqual({ ok: false, error: "INVALID_NAME" });
  });

  test("measures length after trimming, so padding does not count", () => {
    expect(normaliseName(`  ${"A".repeat(20)}  `)).toEqual({ ok: true, name: "A".repeat(20) });
    expect(normaliseName(`  ${"A".repeat(21)}  `)).toEqual({ ok: false, error: "INVALID_NAME" });
  });
});
