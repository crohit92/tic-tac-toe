// WCAG AA contrast for the room screen palette (NFR-04, build spec 8.5). Ratios follow WCAG 2.x.
import { describe, expect, it } from "vitest";
import {
  ACCENT,
  CELL_BORDER,
  FOCUS_RING,
  IDLE_BORDER,
  INK,
  PAPER,
  WIN_BORDER,
  WIN_FILL,
} from "./palette";

function channel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = channel((n >> 16) & 0xff);
  const g = channel((n >> 8) & 0xff);
  const b = channel(n & 0xff);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("palette contrast (WCAG AA)", () => {
  it("text pairs reach 4.5:1", () => {
    expect(contrast(INK, PAPER)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(INK, WIN_FILL)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ACCENT, PAPER)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(PAPER, INK)).toBeGreaterThanOrEqual(4.5);
  });

  it("non-text indicators reach 3:1", () => {
    expect(contrast(ACCENT, PAPER)).toBeGreaterThanOrEqual(3);
    expect(contrast(IDLE_BORDER, PAPER)).toBeGreaterThanOrEqual(3);
    expect(contrast(CELL_BORDER, PAPER)).toBeGreaterThanOrEqual(3);
    expect(contrast(WIN_BORDER, PAPER)).toBeGreaterThanOrEqual(3);
    expect(contrast(FOCUS_RING, PAPER)).toBeGreaterThanOrEqual(3);
  });
});
