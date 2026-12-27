import { randomInt } from "node:crypto";
import { ROOM_CODE_LENGTH } from "../../../packages/protocol/src/index.ts";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function randomCode(): string {
  return Array.from({ length: ROOM_CODE_LENGTH }, () => alphabet[randomInt(alphabet.length)]).join(
    "",
  );
}

export function allocateRoomCode(
  isTaken: (code: string) => boolean,
  drawCode = randomCode,
): string | null {
  for (let attempt = 0; attempt < 32; attempt++) {
    const code = drawCode();
    if (!isTaken(code)) return code;
  }
  return null;
}
