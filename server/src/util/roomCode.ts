// Room code generation and format check (build spec 7.1, A9, FR-04).
// The alphabet leaves out O, 0, I and 1 so codes read clearly when spoken or typed.
// Random values are injected (ADR 0007): the caller passes randomInt.
import { ROOM_CODE_PATTERN } from "../../../shared/src/protocol";

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;

export function generateRoomCode(randomInt: (max: number) => number): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET.charAt(randomInt(ROOM_CODE_ALPHABET.length));
  }
  return code;
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_PATTERN.test(code);
}
