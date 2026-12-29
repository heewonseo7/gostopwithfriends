import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { LocalSeat } from "../components/table-style.tsx";
import { MatchOutcome } from "../features/room/match-outcome.tsx";
import { createMatch, getMatchView } from "../../../packages/engine/src/match.ts";
import { calculateScore, settleStop } from "../../../packages/engine/src/scoring.ts";

const players = ["a", "b", "c"];
let seed = 6321;
const match = createMatch(
  { mode: "gostop", players, roundLimit: 2, initialDealer: "a" },
  (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % limit;
  },
);
const view = getMatchView(match, "a");
const result = {
  reason: "stop" as const,
  winners: ["a"],
  liabilities: [],
  points: [
    { id: "a", delta: 4 },
    { id: "b", delta: -2 },
    { id: "c", delta: -2 },
  ],
};
const room: RoomSnapshot = {
  roomId: "room",
  roomCode: "ABCDEF",
  roomRevision: 2,
  settings: { mode: "gostop", roundLimit: 2, bonusCards: false },
  phase: "finished",
  failureReason: null,
  clock: null,
  forfeit: null,
  host: "a",
  players,
  disconnected: [],
  self: "a",
  contributed: [],
  acknowledged: [],
  readyNext: [],
  commitment: null,
  manifest: null,
  manifestHash: null,
  view: {
    ...view,
    winners: ["a"],
    standings: [
      { id: "b", points: -2, roundWins: 0 },
      { id: "c", points: -2, roundWins: 0 },
      { id: "a", points: 4, roundWins: 1 },
    ],
    round: { ...view.round, result },
  },
};

function render(overrides: Partial<RoomSnapshot> = {}, busy = false) {
  return renderToStaticMarkup(
    createElement(MatchOutcome, { room: { ...room, ...overrides }, busy, send: () => false }),
  );
}

describe("match outcome", () => {
  it("celebrates the named winner on the guest's scorecard", () => {
    const html = renderToStaticMarkup(
      createElement(
        LocalSeat.Provider,
        {
          value: {
            portrait: "spring",
            visitors: ["summer", "autumn"],
            motion: false,
            open: () => {},
          },
        },
        createElement(MatchOutcome, {
          room: { ...room, self: "b", botPlayers: ["a"] },
          busy: false,
          send: () => false,
        }),
      ),
    );
    expect(html).toContain("Bori won");
    expect(html).toContain('data-companion="summer"');
    expect(html).toContain('data-expression="celebrating"');
    expect(html).toContain('data-still="true"');
  });
  it("presents actual winners and sorted cumulative points with a lobby action", () => {
    const html = render();
    expect(html).toContain("You won!");
    expect(html).toContain("+4 pts");
    expect(html).toContain("-2 pts");
    expect(html.indexOf("+4 pts")).toBeLessThan(html.indexOf("-2 pts"));
    expect(html).toContain("Return to lobby");
    expect(html).not.toContain("Ready for next round");
  });
  it("distinguishes joint winners, losses and interrupted games", () => {
    expect(render({ view: { ...room.view!, winners: ["a", "b"] } })).toContain(
      "You tied for first",
    );
    expect(render({ self: "b" })).not.toContain("You won!");
    expect(render({ self: "b", botPlayers: ["a"] })).toContain("Crane won");
    const failed = render({ phase: "failed", failureReason: "handshake_timeout", view: null });
    expect(failed).toContain("Match interrupted");
    expect(failed).toContain("shuffle verification did not finish");
    expect(failed).not.toContain("Winner:");
    expect(failed).toContain("Return to lobby");
  });
  it("uses forfeit winners, rather than engine standings, and labels completed points", () => {
    const html = render({
      phase: "forfeited",
      forfeit: { reason: "resignation", forfeited: ["a"], winners: ["b", "c"], matchRevision: 1 },
    });
    expect(html).toContain("Match forfeited");
    expect(html).toContain("Completed-round points");
    expect(html).toContain("Joint winners: Player 2, Player 3");
    expect(html).not.toContain("You won!");
    const noView = render({
      phase: "forfeited",
      view: null,
      forfeit: { reason: "resignation", forfeited: ["a"], winners: ["b", "c"], matchRevision: 1 },
    });
    expect(noView).toContain("No final-round settlement was made.");
    expect(noView).toContain("Joint winners: Player 2, Player 3");
    expect(noView).not.toContain("Completed-round points");
  });
  it("shows per-round deltas and prevents duplicate, disconnected or busy readiness", () => {
    const current = render({ phase: "round_over" });
    expect(current).toContain("Round complete");
    expect(current).toContain("0/3 players ready");
    expect(current).toContain("Ready for next round");
    expect(render({ phase: "round_over", readyNext: ["a"] })).toMatch(
      /<button[^>]*disabled=""[^>]*>Waiting for others/,
    );
    expect(render({ phase: "round_over", disconnected: ["b"] })).toMatch(
      /<button[^>]*disabled=""[^>]*>Ready for next round/,
    );
    expect(render({ phase: "round_over" }, true)).toMatch(
      /<button[^>]*disabled=""[^>]*>Ready for next round/,
    );
  });
  it("does not render an outcome during play", () => expect(render({ phase: "playing" })).toBe(""));

  it("distinguishes an all-player draw from a drawn round with a match leader", () => {
    const round = {
      ...room.view!.round,
      result: {
        ...result,
        reason: "nagari" as const,
        winners: [],
        points: players.map((id) => ({ id, delta: 0 })),
      },
    };
    const tied = {
      ...room.view!,
      round,
      winners: players,
      standings: players.map((id) => ({ id, points: 0, roundWins: 0 })),
    };
    const draw = render({ view: tied });
    expect(draw).toContain("It’s a draw");
    expect(draw).toContain("Nagari");
    expect(draw).not.toContain("Joint winners");
    expect(draw).not.toContain(">Winner<");
    expect(draw).not.toContain("pays double");
    const next = render({ phase: "round_over", view: { ...tied, winners: [] } });
    expect(next).toContain("Round drawn");
    expect(next).toContain("The next win pays double");
    const ahead = render({ view: { ...room.view!, round } });
    expect(ahead).toContain("You won!");
    expect(ahead).toContain("Nagari");
  });
});

it("shows a fan of the winner's public captures only at a decisive finish", () => {
  const visible = ["hwatu-03-1", "hwatu-08-1", "hwatu-01-1"];
  const changed = {
    ...room.view!,
    round: {
      ...room.view!.round,
      scores: room.view!.round.scores.map((row) =>
        row.id === "a" ? { ...row, score: calculateScore(visible) } : row,
      ),
      players: room.view!.round.players.map((player) => ({
        ...player,
        captured: player.id === "a" ? visible : [],
      })),
    },
  };
  expect(render({ view: changed })).toContain('data-testid="result-fan"');
  expect(render({ view: { ...changed, winners: ["b"] } })).not.toContain(
    'data-testid="result-fan"',
  );
  expect(render({ view: changed, phase: "forfeited" })).not.toContain('data-testid="result-fan"');
  expect(render()).not.toContain('data-testid="result-fan"');
});

it("shows the winning categories, bonuses and individual opponent payments", () => {
  const updated = {
    ...room.view!,
    round: {
      ...room.view!.round,
      scores: room.view!.round.scores.map((row) =>
        row.id === "a" ? { ...row, score: { ...row.score, pi: 3, total: 3 } } : row,
      ),
      result: {
        ...result,
        liabilities: [
          {
            opponent: "b",
            payer: "b",
            base: 3,
            goBonus: 1,
            multipliers: [{ reason: "pi_bak" as const, factor: 2 }],
            points: 8,
          },
          { opponent: "c", payer: "c", base: 3, goBonus: 0, multipliers: [], points: 3 },
        ],
      },
    },
  };
  const html = render({ view: updated });
  expect(html).toContain("You called Stop at 3 points");
  expect(html).toContain("Plain cards +3");
  expect(html).toContain("Player 2 paid");
  expect(html).toContain("Pi-bak");
  expect(html).toContain("Fewer than 5 pi units");
  expect(html).toContain("8 pts");
  expect(html).toContain("Player 3 paid");
  expect(html).toContain("<b>3 pts</b>");
  expect(html).not.toContain("3 = ");
  expect(render({ view: updated, phase: "forfeited" })).not.toContain('data-testid="score-story"');
});

function birdFinish() {
  const captured = ["hwatu-01-1", "hwatu-03-1", "hwatu-02-1", "hwatu-04-1", "hwatu-08-2"];
  const score = calculateScore(captured);
  const declaration = { goCount: 0, lastGoScore: null };
  const payment = settleStop(
    "gostop",
    { id: "a", score, declaration },
    [
      { id: "b", score: calculateScore([]), declaration: { goCount: 1, lastGoScore: 3 } },
      { id: "c", score: calculateScore([]), declaration },
    ],
    false,
  );
  return {
    ...room.view!,
    roundNumber: 2,
    round: {
      ...room.view!.round,
      result: payment,
      players: room.view!.round.players.map((player) =>
        player.id === "a" ? { ...player, captured } : player,
      ),
      scores: room.view!.round.scores.map((row) => (row.id === "a" ? { ...row, score } : row)),
    },
  };
}

it("fans the actual scoring trio and explains redirected Go-bak payments", () => {
  const html = render({ view: birdFinish() });
  expect(html).toContain("Godori +5");
  expect(html).toContain("Plum and bird");
  expect(html).toContain("Wisteria and bird");
  expect(html).toContain("geese");
  expect(html).not.toContain("Pine and crane");
  expect(html).toContain("Player 2 paid for Player 3");
  expect(html).toContain("pays both shares");
});

it("keeps the final round separate from the match leader and avoids a misleading fan", () => {
  const final = {
    ...birdFinish(),
    winners: ["c"],
    standings: [
      { id: "c", points: 15, roundWins: 1 },
      { id: "a", points: 0, roundWins: 1 },
      { id: "b", points: -15, roundWins: 0 },
    ],
  };
  const html = render({ view: final });
  expect(html).toContain("Player 3 won");
  expect(html).toContain("Round 2");
  expect(html).toContain("You called Stop at 5 points");
  expect(html).toContain(">+10</td>");
  expect(html).toContain("0 pts");
  expect(html).not.toContain('data-testid="result-fan"');
});
