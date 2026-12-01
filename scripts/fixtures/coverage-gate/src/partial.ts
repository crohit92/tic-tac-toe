// Fixture for the coverage gate (ADR 0012 section 12.4, ENG-20). Only `covered` is tested by
// partial.check.ts, so function and line coverage stay below 80%.
export function covered(a: number, b: number): number {
  return a + b;
}

export function uncovered(values: number[]): number {
  let total = 0;
  for (const value of values) {
    if (value < 0) {
      total -= value;
    } else {
      total += value;
    }
  }
  return total;
}

export function alsoUncovered(text: string): string {
  return text.trim().toUpperCase();
}
