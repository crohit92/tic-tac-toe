// Fixture for the library rule (ENG-40, ADR 0012 section 12.4): shared/ must not import server/.
// check:deps never scans this folder; scripts/check-deps.test.ts runs dependency-cruiser from here.
import { serverValue } from "../../server/src/value";

export const leaked = (): number => serverValue() + 1;
