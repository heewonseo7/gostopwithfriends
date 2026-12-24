import { isCardId } from "./cards.ts";
import type { CardId } from "./cards.ts";
import type { RoundAction } from "./round.ts";
import type { TurnAction } from "./turn.ts";

function malformed(): never {
  throw new Error("Malformed action");
}

// Only JSON-shaped own data properties are accepted. Rebuild the action rather than
// forwarding a caller-owned object to authoritative game logic.
export function parseRoundAction(value: unknown): RoundAction {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return malformed();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return malformed();
  const keys = Reflect.ownKeys(value);
  const fields = new Map<string, unknown>();
  for (const key of keys) {
    if (typeof key !== "string" || keys.length > 3) return malformed();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) return malformed();
    fields.set(key, descriptor.value);
  }
  const kind = fields.get("type");
  const only = (...allowed: string[]) => {
    if (keys.length !== allowed.length || allowed.some((key) => !fields.has(key))) malformed();
  };
  const card = (key: string): CardId => {
    const id = fields.get(key);
    if (typeof id !== "string" || !isCardId(id)) return malformed();
    return id;
  };
  switch (kind) {
    case "play_card":
      if (fields.has("target")) {
        only("type", "card", "target");
        return { type: kind, card: card("card"), target: card("target") };
      }
      only("type", "card");
      return { type: kind, card: card("card") };
    case "claim_bonus":
    case "shake":
      only("type", "card");
      return { type: kind, card: card("card") };
    case "choose_match":
      only("type", "target");
      return { type: kind, target: card("target") };
    case "bomb": {
      only("type", "month");
      const month = fields.get("month");
      if (typeof month !== "number" || !Number.isInteger(month) || month < 1 || month > 12)
        return malformed();
      return { type: kind, month };
    }
    case "draw_only":
    case "go":
    case "stop":
      only("type");
      return { type: kind };
    default:
      return malformed();
  }
}

export function parseTurnAction(value: unknown): TurnAction {
  const action = parseRoundAction(value);
  if (action.type === "go" || action.type === "stop") return malformed();
  return action;
}
