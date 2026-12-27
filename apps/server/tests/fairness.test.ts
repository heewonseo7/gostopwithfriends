import { expect, test } from "vitest";
import {
  createFairMatch,
  createFairRandomInt,
  verifyFairMatch,
  observeView,
} from "../src/fairness.ts";
import type { ViewObservation } from "../src/fairness.ts";
import { seededRandomInt } from "../../../scripts/random.ts";
import { replayMatch } from "../../../packages/engine/src/index.ts";

const seed = "11".repeat(32),
  aNonce = "22".repeat(32),
  bNonce = "33".repeat(32);
const options = { mode: "matgo", players: ["A", "B"], roundLimit: 3, bonusCards: true } as const;

function prepared() {
  const fair = createFairMatch("vector-1", options, seed);
  fair.contribute("B", bNonce);
  fair.contribute("A", aNonce);
  const start = fair.seal();
  return { fair, start };
}

function finish(
  fair: ReturnType<typeof createFairMatch>,
  players: readonly string[],
  randomSeed: number,
) {
  fair.start();
  const rng = seededRandomInt(randomSeed);
  const observations: ViewObservation[] = [];
  for (let step = 0; step < 10000; step++) {
    const view = fair.view(players[0]!);
    observations.push(observeView(players[0]!, view));
    expect(fair.status()).toEqual({
      phase: view.phase,
      revision: view.revision,
      currentPlayer: view.round.currentPlayer,
    });
    expect(fair.legalActions(players[0]!)).toEqual(view.legalActions);
    if (view.phase === "finished") return { proof: fair.reveal(), observations };
    if (view.phase === "round_over") fair.advance(view.revision);
    else {
      const actor = view.round.currentPlayer;
      const legal = fair.view(actor).legalActions;
      fair.apply(actor, view.revision, legal[rng(legal.length)]!);
    }
  }
  throw new Error("Incomplete match");
}

test("independently computed HMAC known-answer vector is stable", () => {
  const { start } = prepared();
  expect(start.serverCommitment).toBe(
    "43e3d8bff99f546b9595084d2ee04a0a2223ccc2e14b8dd6f8d95b8f4cde0d87",
  );
  const rng = createFairRandomInt(start, seed);
  expect(Array.from({ length: 10 }, () => rng(50))).toEqual([
    37, 43, 23, 3, 29, 48, 27, 13, 46, 30,
  ]);
  expect(() => rng(0)).toThrow();
  const altered = {
    ...start,
    contributions: [{ player: "A", nonce: "44".repeat(32) }, start.contributions[1]!],
  };
  const different = createFairRandomInt(altered, seed);
  expect(Array.from({ length: 10 }, () => different(50))).not.toEqual([
    37, 43, 23, 3, 29, 48, 27, 13, 46, 30,
  ]);
});

test("commitment precedes nonce collection, seal locks contributions, reveal blocked until completion", () => {
  const fair = createFairMatch("privacy-test", options, seed);
  const commit = fair.getCommitment();
  expect(JSON.stringify(commit)).not.toContain(seed);
  expect(() => fair.view("A")).toThrow("not started");
  expect(() => fair.start()).toThrow("sealed");
  expect(() => fair.contribute("C", aNonce)).toThrow();
  expect(() => fair.contribute("A", "short")).toThrow();
  fair.contribute("A", aNonce);
  expect(() => fair.contribute("A", bNonce)).toThrow("already contributed");
  expect(() => fair.seal()).toThrow("Missing");
  fair.contribute("B", bNonce);
  const start = fair.seal();
  expect(start.serverCommitment).toBe(commit.serverCommitment);
  expect(start.contributions.map((c) => c.player)).toEqual(["A", "B"]);
  expect(() => fair.contribute("B", aNonce)).toThrow("sealed");
  expect(() => fair.seal()).toThrow("sealed");
  fair.start();
  expect(() => fair.start()).toThrow("already started");
  expect(() => fair.reveal()).toThrow("before match completion");
  const view = fair.view("A");
  expect(JSON.stringify(view)).not.toContain(seed);
  expect(view.round).not.toHaveProperty("deck");
});

test("completed proof replays every action and matches independently retained player views", () => {
  const { fair, start } = prepared();
  const { proof, observations } = finish(fair, options.players, 42);
  const verified = verifyFairMatch(
    JSON.parse(JSON.stringify(proof)),
    JSON.parse(JSON.stringify(start)),
    observations,
  );
  expect(verified).toMatchObject({
    verified: true,
    anchored: true,
    observationsVerified: observations.length,
    rounds: 3,
    revision: proof.replay.finalRevision,
  });
  expect(verified.standings.reduce((n, p) => n + p.points, 0)).toBe(0);
  expect(verifyFairMatch(proof).anchored).toBe(false);
  const other = prepared();
  const duplicate = finish(other.fair, options.players, 42).proof;
  expect(duplicate).toEqual(proof);
  let observed = 0;
  replayMatch(proof.replay, createFairRandomInt(start, proof.serverSeed), (state) => {
    observed++;
    expect(state.revision).toBe(observed);
  });
  expect(observed).toBe(proof.replay.finalRevision);
});

test("invalid commands are not included in the replay", () => {
  const { fair, start } = prepared();
  fair.start();
  const view = fair.view("A");
  const actor = view.round.currentPlayer;
  expect(() => fair.apply(actor, view.revision - 1, { type: "stop" })).toThrow();
  expect(() => fair.apply(actor, view.revision, { type: "stop", score: 999 })).toThrow();
  expect(fair.view("A")).toEqual(view);
  const rng = seededRandomInt(321);
  for (let i = 0; i < 1000; i++) {
    const current = fair.view("A");
    if (current.phase === "finished") {
      const proof = fair.reveal();
      expect(proof.replay.events).toHaveLength(proof.replay.finalRevision - 1);
      expect(verifyFairMatch(proof, start).verified).toBe(true);
      return;
    }
    if (current.phase === "round_over") fair.advance(current.revision);
    else {
      const next = current.round.currentPlayer;
      const legal = fair.view(next).legalActions;
      fair.apply(next, current.revision, legal[rng(legal.length)]!);
    }
  }
  throw new Error("Incomplete match");
});

test("tampered seed, nonce, commitment, replay, digest, or observed view fails verification", () => {
  const { fair, start } = prepared();
  const { proof, observations } = finish(fair, options.players, 42);
  const alteredStart = {
    ...start,
    contributions: [{ player: "A", nonce: "44".repeat(32) }, start.contributions[1]!],
  };
  const tampered: unknown[] = [
    { ...proof, serverSeed: "aa".repeat(32) },
    { ...proof, start: alteredStart },
    { ...proof, start: { ...start, matchId: "other" } },
    { ...proof, start: { ...start, serverCommitment: "00".repeat(32) } },
    { ...proof, start: { ...start, contributions: [...start.contributions].reverse() } },
    { ...proof, finalStateHash: "00".repeat(32) },
    { ...proof, replay: { ...proof.replay, version: "future" } },
    { ...proof, replay: { ...proof.replay, events: proof.replay.events.slice(1) } },
    { ...proof, replay: { ...proof.replay, finalRevision: proof.replay.finalRevision + 1 } },
    { ...proof, replay: { ...proof.replay, finalPhase: "playing" } },
    {
      ...proof,
      replay: { ...proof.replay, options: { ...proof.replay.options, bonusCards: false } },
    },
  ];
  for (const bad of tampered) expect(() => verifyFairMatch(bad, start)).toThrow();
  const badObservation = { ...observations[0]!, viewHash: "00".repeat(32) };
  expect(() => verifyFairMatch(proof, start, [badObservation])).toThrow(
    "Observed player view mismatch",
  );
  expect(() => verifyFairMatch(proof, start, [observations[0]!, observations[0]!])).toThrow(
    "Duplicate view observation",
  );
});

test("both modes and both deck sizes audit deterministically", () => {
  for (let i = 0; i < 24; i++) {
    const mode = i % 2 ? "matgo" : "gostop";
    const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
    const fair = createFairMatch(
      `match-${i}`,
      { mode, players, roundLimit: 4, bonusCards: i % 3 !== 0 },
      seed,
    );
    players.forEach((player, j) => fair.contribute(player, (j + 1).toString(16).repeat(64)));
    const start = fair.seal();
    const { proof, observations } = finish(fair, players, i);
    expect(verifyFairMatch(proof, start, observations)).toMatchObject({
      verified: true,
      rounds: 4,
    });
  }
}, 30000);
