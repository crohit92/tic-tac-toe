// Display name rules (A10): trim surrounding spaces, then 1 to 20 characters.
// The length check uses the same rule as DisplayNameSchema in shared/protocol.ts.
import { NAME_MAX_LENGTH, type ErrorCode } from "../../../shared/src/protocol";

export type NameResult = { ok: true; name: string } | { ok: false; error: ErrorCode };

export function normaliseName(raw: string): NameResult {
  const name = raw.trim();
  if (name.length < 1 || name.length > NAME_MAX_LENGTH) {
    return { ok: false, error: "INVALID_NAME" };
  }
  return { ok: true, name };
}
