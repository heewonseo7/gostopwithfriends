import type { ReplayLog, ReplayOptions, REPLAY_VERSION } from "../../engine/src/index.ts";

export const FAIRNESS_VERSION = "gostop-hmac-sha256-v1";
export interface Commitment {
  readonly version: typeof FAIRNESS_VERSION;
  readonly engineVersion: typeof REPLAY_VERSION;
  readonly matchId: string;
  readonly options: ReplayOptions;
  readonly serverCommitment: string;
}
export interface NonceContribution {
  readonly player: string;
  readonly nonce: string;
}
export interface StartManifest extends Commitment {
  readonly contributions: readonly NonceContribution[];
}
export interface MatchProof {
  readonly start: StartManifest;
  readonly serverSeed: string;
  readonly replay: ReplayLog;
  readonly finalStateHash: string;
}
