import type {
  Commitment,
  RoomSnapshot,
  StartManifest,
} from "../../../packages/protocol/src/index.ts";

export interface FairnessRecord {
  readonly roomId: string;
  readonly commitment: Commitment;
  readonly nonce: string;
  readonly manifest: StartManifest | null;
}

export function canonical(value: unknown): string {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (typeof value !== "object" || value === null) throw new Error("Invalid fairness data");
  const object = value as Record<string, unknown>;
  return (
    "{" +
    Object.keys(object)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + canonical(object[key]))
      .join(",") +
    "}"
  );
}
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
export function validateCommitment(room: RoomSnapshot): Commitment {
  const commitment = room.commitment;
  const options = commitment?.options;
  if (
    !commitment ||
    commitment.version !== "gostop-hmac-sha256-v1" ||
    commitment.engineVersion !== "gostop-engine-v1" ||
    commitment.matchId !== room.roomId ||
    !/^[a-f0-9]{64}$/.test(commitment.serverCommitment) ||
    !options ||
    options.mode !== room.settings.mode ||
    options.roundLimit !== room.settings.roundLimit ||
    options.bonusCards !== room.settings.bonusCards ||
    (options.cupRule ?? "auto") !== (room.settings.cupRule ?? "auto") ||
    options.initialDealer !== undefined ||
    options.exceptionPreset !==
      (room.settings.mode === "matgo" ? "hangame_matgo" : "traditional") ||
    canonical(options.players) !== canonical(room.players)
  )
    throw new Error("Shuffle commitment does not match the room settings.");
  return commitment;
}

export function createContribution(room: RoomSnapshot): FairnessRecord {
  const commitment = validateCommitment(room);
  return {
    roomId: room.roomId,
    commitment,
    nonce: hex(crypto.getRandomValues(new Uint8Array(32))),
    manifest: null,
  };
}

export async function validateManifest(
  room: RoomSnapshot,
  record: FairnessRecord,
): Promise<StartManifest> {
  const manifest = room.manifest;
  const commitment = validateCommitment(room);
  if (
    !manifest ||
    record.roomId !== room.roomId ||
    canonical(record.commitment) !== canonical(commitment)
  )
    throw new Error("Previously retained shuffle commitment does not match.");
  const { contributions, ...header } = manifest;
  if (
    canonical(header) !== canonical(commitment) ||
    !Array.isArray(contributions) ||
    contributions.length !== room.players.length ||
    contributions.some(
      (item, i) => item.player !== room.players[i] || !/^[a-f0-9]{64}$/.test(item.nonce),
    ) ||
    contributions.find((item) => item.player === room.self)?.nonce !== record.nonce
  )
    throw new Error("Shuffle manifest does not contain the expected contributions.");
  if (!crypto.subtle) throw new Error("Shuffle verification requires localhost or HTTPS.");
  const hash = hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(manifest))),
    ),
  );
  if (hash !== room.manifestHash) throw new Error("Shuffle manifest hash mismatch.");
  if (record.manifest && canonical(record.manifest) !== canonical(manifest))
    throw new Error("Shuffle manifest changed.");
  return manifest;
}
