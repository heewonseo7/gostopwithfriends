import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CardInteraction } from "../components/card-interaction.tsx";
import { describe, expect, it } from "vitest";
import type { RoundAction } from "../../../packages/engine/src/round.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import {
  boardControls,
  boardInteractionKey,
  cardFocusIndex,
  isHeldActivation,
} from "../lib/board-controls.ts";

describe("keyboard play", () => {
  it.each(["Enter", " "])("requires a fresh %j press to confirm a selection", (key) => {
    expect(isHeldActivation({ key, repeat: false })).toBe(false);
    expect(isHeldActivation({ key, repeat: true })).toBe(true);
  });

  it("moves within the playable hand or capture pair without blocking normal keys", () => {
    expect(isHeldActivation({ key: "ArrowRight", repeat: true })).toBe(false);
    expect(cardFocusIndex("ArrowRight", 2, 10)).toBe(3);
    expect(cardFocusIndex("ArrowLeft", 0, 10)).toBe(9);
    expect(cardFocusIndex("ArrowRight", 1, 2)).toBe(0);
    expect(cardFocusIndex("End", 0, 10)).toBe(9);
    expect(cardFocusIndex("Home", 9, 10)).toBe(0);
    expect(cardFocusIndex("Tab", 0, 2)).toBeNull();
    expect(cardFocusIndex("Enter", 0, 2)).toBeNull();
    expect(cardFocusIndex("ArrowLeft", -1, 0)).toBeNull();
  });
});

const ordinary = { type: "play_card", card: "plain" } as const;
const left = { type: "play_card", card: "pair", target: "left" } as const;
const right = { type: "play_card", card: "pair", target: "right" } as const;
const claim = { type: "claim_bonus", card: "bonus" } as const;
const shake = { type: "shake", card: "plain" } as const;
const bomb = { type: "bomb", month: 3 } as const;
const draw = { type: "draw_only" } as const;
const go = { type: "go" } as const;
const stop = { type: "stop" } as const;
const matchLeft = { type: "choose_match", target: "left" } as const;
const matchRight = { type: "choose_match", target: "right" } as const;

function snapshot(
  actions: readonly RoundAction[] = [ordinary, left, right, claim, shake, bomb, draw],
) {
  return {
    phase: "playing" as const,
    disconnected: [] as string[],
    view: {
      legalActions: actions,
      round: { hand: ["plain", "pair", "bonus", "unavailable"], table: ["left", "right", "other"] },
    },
  };
}
describe("server-driven board controls", () => {
  it("exposes selectable hand cards but never submits before a selection", () => {
    const controls = boardControls(snapshot(), false, null);
    expect([...controls.selectable]).toEqual(["plain", "pair", "bonus"]);
    expect(controls.selectedActions).toEqual([]);
    expect(controls.tableActions.size).toBe(0);
    expect(controls.globalActions).toEqual([bomb, draw]);
  });

  it("offers ordinary play and shake as independent actions for a selected card", () => {
    const controls = boardControls(snapshot(), false, "plain");
    expect(controls.selectedActions).toEqual([ordinary, shake]);
    expect(controls.tableActions.size).toBe(0);
  });

  it("offers exactly the server-supplied match targets for the selected card", () => {
    const controls = boardControls(snapshot(), false, "pair");
    expect([...controls.tableActions.entries()]).toEqual([
      ["left", left],
      ["right", right],
    ]);
    expect(controls.tableActions.has("other")).toBe(false);
    expect(controls.selectedActions).toEqual([]);
    expect(boardControls(snapshot(), false, null).tableActions.size).toBe(0);
  });

  it("presents a bonus claim without inventing an ordinary play", () => {
    const controls = boardControls(snapshot(), false, "bonus");
    expect(controls.selectedActions).toEqual([claim]);
    expect(controls.tableActions.size).toBe(0);
  });

  it("supports a stock-draw choice without selecting any hand card", () => {
    const controls = boardControls(snapshot([matchLeft, matchRight]), false, null);
    expect(controls.selectable.size).toBe(0);
    expect([...controls.tableActions.values()]).toEqual([matchLeft, matchRight]);
    expect(controls.selectedActions).toEqual([]);
  });

  it("supports only the offered Go or Stop decisions", () => {
    const controls = boardControls(snapshot([go, stop]), false, null);
    expect(controls.globalActions).toEqual([go, stop]);
    expect(controls.selectable.size).toBe(0);
    expect(boardControls(snapshot([stop]), false, null).globalActions).toEqual([stop]);
  });

  it("prompts for Stop alone on the final draw and offers both calls when play can continue", () => {
    function decision(actions: RoundAction[], deckCount: number) {
      const base = snapshot(actions);
      const room = {
        ...base,
        view: {
          ...base.view,
          round: { hand: deckCount ? ["hwatu-01-1"] : [], table: [], deckCount },
        },
      } as unknown as RoomSnapshot;
      return renderToStaticMarkup(
        createElement(CardInteraction, { room, busy: false, onAction: () => false }),
      );
    }
    const lastDraw = decision([stop], 0);
    expect(lastDraw).toContain("The deck is empty. Call Stop to score.");
    expect(lastDraw).toContain('data-move="stop"');
    expect(lastDraw).not.toContain('data-move="go"');
    expect(lastDraw).not.toContain(">None<");
    const earlier = decision([go, stop], 2);
    expect(earlier).toContain("Choose Go or Stop.");
    expect(earlier).toContain('data-move="go"');
    expect(earlier).toContain('data-move="stop"');
  });

  it("does not create controls for an unknown hand card or a nonexistent target", () => {
    const controls = boardControls(
      snapshot([
        { type: "play_card", card: "not-in-hand" },
        { type: "play_card", card: "pair", target: "not-on-table" },
        { type: "choose_match", target: "not-on-table" },
      ]),
      false,
      "pair",
    );
    expect(controls.selectable.size).toBe(0);
    expect(controls.selectedActions).toEqual([]);
    expect(controls.tableActions.size).toBe(0);
  });

  it.each([
    [snapshot(), true],
    [{ ...snapshot(), disconnected: ["opponent"] }, false],
    [{ ...snapshot(), phase: "round_over" as const }, false],
    [{ ...snapshot(), phase: "finished" as const }, false],
    [{ ...snapshot(), phase: "forfeited" as const }, false],
    [{ ...snapshot(), view: null }, false],
    [snapshot([]), false],
  ] as const)("disables all controls while unavailable (%#)", (room, busy) => {
    expect(boardControls(room, busy, "pair")).toEqual({
      selectable: new Set(),
      tableActions: new Map(),
      selectedActions: [],
      globalActions: [],
    });
  });

  it("never carries actions from a previously selected card into a new selection", () => {
    expect(boardControls(snapshot(), false, "pair").tableActions.size).toBe(2);
    const next = boardControls(snapshot([ordinary, bomb]), false, "pair");
    expect(next.tableActions.size).toBe(0);
    expect(next.selectedActions).toEqual([]);
    expect(next.selectable.has("pair")).toBe(false);
  });

  it("keys selection by room, seat, revisions and lock state", () => {
    // Only these fields are read by the key helper.
    const room = {
      ...snapshot(),
      roomId: "room",
      self: "first",
      roomRevision: 2,
      view: { ...snapshot().view, revision: 1 },
    } as unknown as RoomSnapshot;
    const key = boardInteractionKey(room, false);
    expect(boardInteractionKey(room, false)).toBe(key);
    expect(boardInteractionKey(room, true)).not.toBe(key);
    expect(boardInteractionKey({ ...room, disconnected: ["other"] }, false)).not.toBe(key);
    expect(boardInteractionKey({ ...room, roomRevision: 3 }, false)).not.toBe(key);
    expect(boardInteractionKey({ ...room, self: "second" }, false)).not.toBe(key);
    expect(boardInteractionKey({ ...room, roomId: "other" }, false)).not.toBe(key);
    expect(boardInteractionKey({ ...room, view: { ...room.view!, revision: 2 } }, false)).not.toBe(
      key,
    );
  });
});
