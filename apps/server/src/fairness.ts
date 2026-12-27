import { createHash, createHmac, randomBytes } from "node:crypto";
import {
  getMatchView,
  getMatchActions,
  normalizeReplayOptions,
  parseReplayLog,
  recordMatchAction,
  recordMatchAdvance,
  replayMatch,
  startRecordedMatch,
  REPLAY_VERSION,
} from "../../../packages/engine/src/index.ts";
import type {
  MatchOptions,
  RandomInt,
  RecordedMatch,
  ReplayOptions,
} from "../../../packages/engine/src/index.ts";

import { FAIRNESS_VERSION } from "../../../packages/protocol/src/fairness.ts";
import type {
  Commitment,
  MatchProof,
  StartManifest,
} from "../../../packages/protocol/src/fairness.ts";
export { FAIRNESS_VERSION };
export type {
  Commitment,
  MatchProof,
  StartManifest,
  NonceContribution,
} from "../../../packages/protocol/src/fairness.ts";

function hex256(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^([0-9a-f]{64})$/.test(value))
    throw new Error("Expected 32-byte lowercase hex");
}

function object(value: unknown): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    throw new Error("Invalid proof object");
  return value as Record<string, unknown>;
}
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(value).length !== keys.length || keys.some((k) => !Object.hasOwn(value, k)))
    throw new Error("Invalid proof fields");
}

function canonical(value: unknown): string {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    if (typeof value === "number" && !Number.isFinite(value))
      throw new Error("Non-finite proof number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const obj = object(value);
  return (
    "{" +
    Object.keys(obj)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + canonical(obj[key]))
      .join(",") +
    "}"
  );
}
function hash(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export function fingerprintStartManifest(manifest: StartManifest): string {
  return hash(parseManifest(manifest));
}

function validateMatchId(matchId: unknown): asserts matchId is string {
  if (typeof matchId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(matchId))
    throw new Error("Invalid match ID");
}

function commitmentFor(matchId: string, options: ReplayOptions, seed: string): Commitment {
  validateMatchId(matchId);
  hex256(seed);
  const header = {
    version: FAIRNESS_VERSION,
    engineVersion: REPLAY_VERSION,
    matchId,
    options,
  } as const;
  return {
    ...header,
    serverCommitment: hash({ domain: "gostop/server-commitment/v1", header, seed }),
  };
}

function parseManifest(raw: unknown): StartManifest {
  const value = object(raw);
  exactKeys(value, [
    "version",
    "engineVersion",
    "matchId",
    "options",
    "serverCommitment",
    "contributions",
  ]);
  if (value.version !== FAIRNESS_VERSION || value.engineVersion !== REPLAY_VERSION)
    throw new Error("Unsupported fairness version");
  validateMatchId(value.matchId);
  hex256(value.serverCommitment);
  // Reuse the replay parser for exact, canonical match options.
  const options = parseReplayLog({
    version: REPLAY_VERSION,
    options: value.options,
    events: [],
    finalRevision: 1,
    finalPhase: "playing",
  }).options;
  if (!Array.isArray(value.contributions) || value.contributions.length !== options.players.length)
    throw new Error("Invalid contribution count");
  const contributions = value.contributions.map((rawContribution, i) => {
    const contribution = object(rawContribution);
    exactKeys(contribution, ["player", "nonce"]);
    if (contribution.player !== options.players[i])
      throw new Error("Invalid contribution order or seat");
    hex256(contribution.nonce);
    return { player: options.players[i]!, nonce: contribution.nonce };
  });
  return {
    version: FAIRNESS_VERSION,
    engineVersion: REPLAY_VERSION,
    matchId: value.matchId,
    options,
    serverCommitment: value.serverCommitment,
    contributions,
  };
}

function verifyCommitment(manifest: StartManifest, seed: string): void {
  const expected = commitmentFor(manifest.matchId, manifest.options, seed);
  if (expected.serverCommitment !== manifest.serverCommitment)
    throw new Error("Server commitment mismatch");
}

/**
 * Deterministic HMAC counter stream. 32-bit words sampled using rejection, never
 * naïve modulo reduction; counter is unsigned 64-bit big-endian from zero.
 */
export function createFairRandomInt(manifest: StartManifest, seed: string): RandomInt {
  const normalized = parseManifest(manifest);
  hex256(seed);
  verifyCommitment(normalized, seed);
  const key = createHmac("sha256", Buffer.from(seed, "hex"))
    .update(canonical({ domain: "gostop/deck-key/v1", start: normalized }))
    .digest();
  let counter = 0n;
  let block = Buffer.alloc(0);
  let offset = 0;
  function word(): number {
    if (offset >= block.length) {
      const buf = Buffer.alloc(8);
      buf.writeBigUInt64BE(counter++);
      block = createHmac("sha256", key).update("gostop/deck-stream/v1\0").update(buf).digest();
      offset = 0;
    }
    const value = block.readUInt32BE(offset);
    offset += 4;
    return value;
  }
  return (max) => {
    if (!Number.isSafeInteger(max) || max < 1 || max > 0x100000000)
      throw new Error("Invalid random bound");
    const limit = Math.floor(0x100000000 / max) * max;
    let value = word();
    while (value >= limit) value = word();
    return value % max;
  };
}

/** Server-owned lifecycle. No secret, RNG, raw state or ongoing replay exposed. */
export function createFairMatch(
  matchId: string,
  options: MatchOptions,
  seed = randomBytes(32).toString("hex"),
) {
  const normalized = normalizeReplayOptions(options);
  const commitment = commitmentFor(matchId, normalized, seed);
  const contributions = new Map<string, string>();
  let manifest: StartManifest | undefined;
  let rng: RandomInt | undefined;
  let recorded: RecordedMatch | undefined;
  function current(): RecordedMatch {
    if (!recorded) throw new Error("Match has not started");
    return recorded;
  }
  return {
    getCommitment: () => structuredClone(commitment),
    contribute(player: string, nonce: string) {
      if (manifest) throw new Error("Contributions are sealed");
      if (!normalized.players.includes(player)) throw new Error("Unknown contributing seat");
      hex256(nonce);
      if (contributions.has(player)) throw new Error("Seat has already contributed");
      contributions.set(player, nonce);
    },
    seal(): StartManifest {
      if (manifest) throw new Error("Contributions are sealed");
      if (contributions.size !== normalized.players.length)
        throw new Error("Missing player contributions");
      manifest = {
        ...commitment,
        contributions: normalized.players.map((player) => ({
          player,
          nonce: contributions.get(player)!,
        })),
      };
      return structuredClone(manifest);
    },
    start() {
      if (recorded) throw new Error("Match already started");
      if (!manifest) throw new Error("Contributions must be sealed first");
      rng = createFairRandomInt(manifest, seed);
      recorded = startRecordedMatch(normalized, rng);
    },
    status() {
      const state = current().state;
      return {
        phase: state.phase,
        revision: state.revision,
        currentPlayer: state.round.board.currentPlayer,
      };
    },
    legalActions(player: string) {
      return getMatchActions(current().state, player);
    },
    view(player: string) {
      return getMatchView(current().state, player);
    },
    apply(player: string, revision: number, action: unknown) {
      recorded = recordMatchAction(current(), player, revision, action);
    },
    advance(revision: number) {
      recorded = recordMatchAdvance(current(), revision, rng!);
    },
    reveal(): MatchProof {
      const match = current();
      if (match.state.phase !== "finished")
        throw new Error("Cannot reveal randomness before match completion");
      return structuredClone({
        start: manifest!,
        serverSeed: seed,
        replay: match.log,
        finalStateHash: hash(match.state),
      });
    },
  };
}

// Independent verifier. An observed manifest is the actual public value retained by
// a player before play, not a value received only with the final proof.
export interface ViewObservation {
  readonly player: string;
  readonly revision: number;
  readonly viewHash: string;
}

export function observeView(
  player: string,
  view: ReturnType<typeof getMatchView>,
): ViewObservation {
  return { player, revision: view.revision, viewHash: hash(view) };
}

export function verifyFairMatch(
  raw: unknown,
  observedStart?: unknown,
  observations: readonly ViewObservation[] = [],
) {
  const proof = object(raw);
  exactKeys(proof, ["start", "serverSeed", "replay", "finalStateHash"]);
  const start = parseManifest(proof.start);
  hex256(proof.serverSeed);
  hex256(proof.finalStateHash);
  if (observedStart !== undefined && canonical(start) !== canonical(parseManifest(observedStart)))
    throw new Error("Observed start manifest mismatch");
  const replay = parseReplayLog(proof.replay);
  if (canonical(replay.options) !== canonical(start.options))
    throw new Error("Replay options mismatch");
  if (replay.finalPhase !== "finished") throw new Error("Proof is not a completed match");
  if (!Array.isArray(observations) || observations.length > 30003)
    throw new Error("Invalid observation list");
  const byRevision = new Map<number, ViewObservation[]>();
  for (const observation of observations) {
    if (
      !start.options.players.includes(observation.player) ||
      !Number.isSafeInteger(observation.revision) ||
      observation.revision < 1 ||
      observation.revision > replay.finalRevision
    )
      throw new Error("Invalid view observation");
    hex256(observation.viewHash);
    const entries = byRevision.get(observation.revision) ?? [];
    if (entries.some((entry) => entry.player === observation.player))
      throw new Error("Duplicate view observation");
    entries.push(observation);
    byRevision.set(observation.revision, entries);
  }
  const state = replayMatch(
    replay,
    createFairRandomInt(start, proof.serverSeed),
    observations.length
      ? (state) => {
          for (const observation of byRevision.get(state.revision) ?? []) {
            if (hash(getMatchView(state, observation.player)) !== observation.viewHash)
              throw new Error("Observed player view mismatch");
          }
        }
      : undefined,
  );
  if (hash(state) !== proof.finalStateHash) throw new Error("Replayed state hash mismatch");
  return {
    verified: true,
    anchored: observedStart !== undefined,
    observationsVerified: observations.length,
    matchId: start.matchId,
    revision: state.revision,
    rounds: state.history.length,
    standings: getMatchView(state, start.options.players[0]!).standings,
    finalStateHash: proof.finalStateHash,
  };
}
