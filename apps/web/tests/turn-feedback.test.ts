import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import type { TurnRecord } from "../../../packages/engine/src/turn.ts";
import type { PiTransfer } from "../../../packages/engine/src/rewards.ts";
import { initialClientState } from "../lib/multiplayer.ts";
import type { ClientState } from "../lib/multiplayer.ts";
import { initialPresentation, updatePresentation, specialLabels } from "../lib/turn-feedback.ts";
import { TurnFeedback } from "../components/turn-feedback.tsx";
import { Cards } from "../components/cards.tsx";
import { CARDS } from "../../../packages/engine/src/cards.ts";

const played = CARDS[0]!.id;
const drawn = CARDS[4]!.id;
const target = CARDS[5]!.id;
const other = CARDS[8]!.id;
const transferCard = CARDS.find((c) => c.piValue === 1)!.id;
const secretCard = "private-replacement-card";
const record: TurnRecord = {
  playerId: "a",
  move: "play_card",
  played,
  playedCards: [played],
  drawn,
  revealed: [],
  captured: [played, drawn],
  specials: [{ kind: "jjok", month: 1, piReward: 1 }],
};
const transfer: PiTransfer = {
  from: "b",
  to: "a",
  cards: [transferCard],
  units: 1,
  reason: "jjok",
};

type Round = NonNullable<RoomSnapshot["view"]>["round"];
const baseRound = {
  currentPlayer: "a",
  hand: [secretCard],
  table: [target, other],
  players: [
    { id: "a", captured: [] },
    { id: "b", captured: [transferCard] },
  ],
  pending: null,
  lastTurn: null,
  lastTransfers: [],
  preplayBonuses: [],
  scores: [
    { id: "a", declaration: { goCount: 0 } },
    { id: "b", declaration: { goCount: 0 } },
  ],
  result: null,
} as unknown as Round;

function state(
  revision: number,
  patch: Partial<Round> = {},
  overrides: Partial<RoomSnapshot> = {},
): ClientState {
  return {
    ...initialClientState,
    connection: "connected",
    room: {
      roomId: "room",
      self: "b",
      phase: "playing",
      roomRevision: revision,
      disconnected: [],
      players: ["a", "b"],
      view: {
        config: { players: ["a", "b"] },
        roundNumber: 1,
        revision,
        round: { ...baseRound, ...patch },
      },
      ...overrides,
    } as unknown as RoomSnapshot,
  };
}

const nextRound: Partial<Round> = {
  lastTurn: record,
  lastTransfers: [transfer],
  table: [other],
  players: [
    { id: "a", handCount: 5, captured: [played, drawn, transferCard] },
    { id: "b", handCount: 5, captured: [] },
  ],
  currentPlayer: "b",
};
const observe = (before: ClientState, after: ClientState) =>
  updatePresentation(updatePresentation(initialPresentation, before), after);

describe("confirmed-turn feedback", () => {
  it("projects only public movement from a single new turn and highlights actual capture arrivals", () => {
    const event = observe(state(1), state(2, nextRound)).feedback!;
    expect(event).toMatchObject({
      actor: "a",
      action: "play_card",
      played: [played],
      drawn,
      captures: [{ player: "a", cards: [played, drawn, transferCard] }],
      transfers: [transfer],
      specials: record.specials,
      nextPlayer: "b",
    });
    expect(JSON.stringify(event)).not.toContain(secretCard);
  });

  it("shows cards newly placed on the table without interpreting the rules", () => {
    const event = observe(
      state(1),
      state(2, {
        lastTurn: { ...record, specials: [], captured: [] },
        table: [target, other, played, drawn],
        currentPlayer: "b",
      }),
    ).feedback!;
    expect(event.tableArrivals).toEqual([played, drawn]);
    expect(event.captures).toEqual([]);
  });

  it("does not animate a first snapshot, duplicate revision, or room-only update", () => {
    const start = updatePresentation(initialPresentation, state(2, nextRound));
    expect(start.feedback).toBeNull();
    const current = observe(state(1), state(2, nextRound));
    const repeated = updatePresentation(current, state(2, nextRound, { roomRevision: 7 }));
    expect(repeated.feedback).toBe(current.feedback);
  });

  it("does not replay historical moves after a reconnect, skipped revision, or new round", () => {
    const opening = state(1);
    const confirmed = state(2, nextRound);
    const current = observe(opening, confirmed);
    const reconnecting = updatePresentation(current, { ...confirmed, connection: "recovering" });
    expect(reconnecting.feedback).toBeNull();
    expect(updatePresentation(reconnecting, confirmed).feedback).toBeNull();
    expect(observe(opening, state(3, nextRound)).feedback).toBeNull();
    expect(observe(opening, state(2, nextRound, { roomId: "new" })).feedback).toBeNull();
    const next = state(2, nextRound);
    const roundTwo = {
      ...next,
      room: { ...next.room!, view: { ...next.room!.view!, roundNumber: 2 } },
    };
    expect(observe(opening, roundTwo).feedback).toBeNull();
    expect(
      updatePresentation(current, state(2, nextRound, { disconnected: ["a"] })).feedback,
    ).toBeNull();
    expect(updatePresentation(current, { ...confirmed, room: null }).feedback).toBeNull();
  });

  it("uses new bonus claims, never the replacement hand card or persisted turn record", () => {
    const before = state(2, nextRound);
    const after = state(3, {
      ...nextRound,
      preplayBonuses: ["bonus-pi-2"],
      lastTransfers: [],
      players: [
        { id: "a", handCount: 5, captured: [played, drawn, transferCard] },
        { id: "b", handCount: 5, captured: ["bonus-pi-2"] },
      ],
    });
    const event = observe(before, after).feedback!;
    expect(event).toMatchObject({
      actor: "b",
      action: "claim_bonus",
      claimed: ["bonus-pi-2"],
      played: [],
      drawn: null,
      specials: [],
      transfers: [],
    });
    expect(JSON.stringify(event)).not.toContain(secretCard);
  });

  it("animates a pending draw once and separately reports the resolved capture and transfers", () => {
    const partialRecord: TurnRecord = {
      ...record,
      captured: [played],
      specials: [{ kind: "bomb" as const, month: 1, piReward: 1 }],
    };
    const pending = state(2, {
      lastTurn: partialRecord,
      pending: { card: drawn, options: [target, other] },
      players: [
        { id: "a", handCount: 4, captured: [played] },
        { id: "b", handCount: 5, captured: [transferCard] },
      ],
    });
    const first = observe(state(1), pending);
    expect(first.feedback).toMatchObject({
      drawn,
      captures: [{ player: "a", cards: [played] }],
      transfers: [],
    });
    const finished = state(3, {
      ...nextRound,
      lastTurn: { ...partialRecord, captured: [played, drawn, target] },
      players: [
        { id: "a", handCount: 4, captured: [played, drawn, target, transferCard] },
        { id: "b", handCount: 5, captured: [] },
      ],
    });
    const second = updatePresentation(first, finished).feedback!;
    expect(second).toMatchObject({
      action: "choose_match",
      played: [],
      drawn: null,
      specials: [],
      captures: [{ player: "a", cards: [drawn, target, transferCard] }],
      transfers: [transfer],
    });
  });

  it("reports Go and Stop without replaying the last card action or transfers", () => {
    const before = state(2, { ...nextRound, currentPlayer: "a" });
    const go = state(3, {
      ...nextRound,
      scores: [{ id: "a", declaration: { goCount: 1 } }] as unknown as Round["scores"],
    });
    expect(observe(before, go).feedback).toMatchObject({
      action: "go",
      actor: "a",
      goCount: 1,
      drawn: null,
      specials: [],
      transfers: [],
    });
    const stop = state(
      3,
      {
        ...nextRound,
        currentPlayer: "a",
        result: { reason: "stop", winners: ["a"], liabilities: [], points: [] },
      },
      { phase: "finished" },
    );
    expect(observe(before, stop).feedback).toMatchObject({
      action: "stop",
      actor: "a",
      drawn: null,
      specials: [],
      nextPlayer: null,
    });
  });

  it("shows public shake reveal and stock bonus without treating them as extra captures", () => {
    const special: TurnRecord = {
      ...record,
      move: "shake",
      revealed: [played, target, other],
      stockBonuses: ["bonus-pi-3"],
      captured: [],
      specials: [{ kind: "shake", month: 1, piReward: 0 }],
    };
    const event = observe(state(1), state(2, { lastTurn: special })).feedback!;
    expect(event).toMatchObject({
      action: "shake",
      revealed: special.revealed,
      stockBonuses: ["bonus-pi-3"],
      captures: [],
    });
  });

  it("renders confirmed public card movement, special labels, and actual pi transfer feedback", () => {
    const presentation = observe(state(1), state(2, nextRound));
    const html = renderToStaticMarkup(
      createElement(TurnFeedback, {
        room: presentation.client.room!,
        feedback: presentation.feedback,
      }),
    );
    expect(html).toContain("feedback-play");
    expect(html).toContain("feedback-draw");
    expect(html).toContain("Jjok · 쪽");
    expect(html).toContain("Player 1 received 1 pi from Player 2 (you)");
    expect(html).toContain("gained 3 captured cards");
    expect(html).not.toContain(secretCard);
    expect(Object.keys(specialLabels)).toHaveLength(8);
  });

  it("only marks actual destination arrivals, with motion opt-in for persistent capture groups", () => {
    const html = renderToStaticMarkup(
      createElement(Cards, {
        ids: [played, drawn],
        arrivals: new Set([drawn]),
        arrivalAnimation: true,
      }),
    );
    expect(html.match(/data-arrival="true"/g)).toHaveLength(1);
    expect(html.match(/card-arrival-animate/g)).toHaveLength(1);
  });
});

describe("confirmed opening motion", () => {
  it("deals only after observing the initial start acknowledgement transition", () => {
    const waiting = state(0, {}, { phase: "awaiting_start_ack", view: null });
    const playing = state(1);
    const opening = observe(waiting, playing);
    expect(opening.dealId).not.toBeNull();
    expect(opening.feedback).toBeNull();
    expect(updatePresentation(opening, playing).dealId).toBe(opening.dealId);
    expect(updatePresentation(initialPresentation, playing).dealId).toBeNull();
    expect(updatePresentation(opening, { ...playing, connection: "recovering" }).dealId).toBeNull();
  });

  it("deals on an adjacent ready-next transition, not skipped rounds", () => {
    const before = state(5, {}, { phase: "round_over" });
    const next = state(6);
    const playing = {
      ...next,
      room: { ...next.room!, view: { ...next.room!.view!, roundNumber: 2 } },
    };
    expect(observe(before, playing).dealId).not.toBeNull();
    expect(observe(state(3, {}, { phase: "round_over" }), playing).dealId).toBeNull();
  });
});
