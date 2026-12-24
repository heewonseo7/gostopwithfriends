import { expect, test } from "vitest";
import {
  startRecordedMatch,
  recordMatchAction,
  recordMatchAdvance,
  replayMatch,
  parseReplayLog,
  getMatchActions,
} from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

test("replay reconstructs exact engine state using the same independent RNG, including advances", () => {
  const rng = seededRandomInt(21);
  const bot = seededRandomInt(22);
  let recorded = startRecordedMatch(
    { mode: "gostop", players: ["A", "B", "C"], roundLimit: 5, bonusCards: true },
    rng,
  );
  while (recorded.state.phase !== "finished") {
    const state = recorded.state;
    if (state.phase === "round_over") recorded = recordMatchAdvance(recorded, state.revision, rng);
    else {
      const player = state.round.board.currentPlayer;
      const legal = getMatchActions(state, player);
      recorded = recordMatchAction(recorded, player, state.revision, legal[bot(legal.length)]!);
    }
  }
  expect(recorded.log.events.filter((e) => e.kind === "advance")).toHaveLength(4);
  const reconstructed = replayMatch(JSON.parse(JSON.stringify(recorded.log)), seededRandomInt(21));
  expect(reconstructed).toEqual(recorded.state);
  expect(() => replayMatch(recorded.log, seededRandomInt(22))).toThrow();
});

test("malformed replay fields and duplicated or reordered event revisions are rejected", () => {
  const rng = seededRandomInt(0);
  let record = startRecordedMatch(
    { mode: "matgo", players: ["A", "B"], initialDealer: "A", roundLimit: 2 },
    rng,
  );
  if (record.state.phase === "playing") {
    const player = record.state.round.board.currentPlayer;
    record = recordMatchAction(
      record,
      player,
      record.state.revision,
      getMatchActions(record.state, player)[0]!,
    );
  }
  const log = record.log;
  expect(() => parseReplayLog({ ...log, options: { ...log.options, roundLimit: null } })).toThrow();
  expect(() => parseReplayLog({ ...log, extra: true })).toThrow();
  expect(() =>
    parseReplayLog({ ...log, events: [{ kind: "advance", revision: 2 }], finalRevision: 2 }),
  ).toThrow();
});
