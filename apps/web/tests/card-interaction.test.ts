import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CARDS } from "../../../packages/engine/src/cards.ts";
import type { RoundAction } from "../../../packages/engine/src/round.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { CardInteraction } from "../components/card-interaction.tsx";

const hand = CARDS[0]!;
const target1 = CARDS[1]!;
const target2 = CARDS[2]!;
const unrelated = CARDS[4]!;

function markup(actions: RoundAction[], pending = false, busy = false) {
  const room = {
    phase: "playing",
    disconnected: [],
    view: {
      legalActions: actions,
      round: {
        hand: [hand.id],
        table: [target1.id, target2.id, unrelated.id],
        deckCount: 21,
        pending: pending ? { card: CARDS[3]!.id, options: [target1.id, target2.id] } : null,
      },
    },
  } as unknown as RoomSnapshot;
  return renderToStaticMarkup(
    createElement(CardInteraction, { room, busy, onAction: () => false }),
  );
}

it("renders selectable hand cards as native buttons without exposing play controls before selection", () => {
  const html = markup([
    { type: "play_card", card: hand.id, target: target1.id },
    { type: "play_card", card: hand.id, target: target2.id },
  ]);
  expect(html).toMatch(
    new RegExp(`<button[^>]+data-card-id="${hand.id}"[^>]+aria-pressed="false"`),
  );
  expect(html.match(/<button/g)).toHaveLength(1);
  expect(html).toContain("Select a card from your hand.");
});

it("renders a pending public draw and buttons only for legal targets", () => {
  const html = markup(
    [
      { type: "choose_match", target: target1.id },
      { type: "choose_match", target: target2.id },
    ],
    true,
  );
  expect(html).toContain('data-testid="pending-card"');
  expect(html.match(/<button/g)).toHaveLength(2);
  for (const id of [target1.id, target2.id])
    expect(html).toMatch(new RegExp(`<button[^>]+data-card-id="${id}"`));
  expect(html).not.toMatch(new RegExp(`<button[^>]+data-card-id="${unrelated.id}"`));
  expect(html).not.toMatch(new RegExp(`<button[^>]+data-card-id="${hand.id}"`));
});

it("preserves visible card faces but removes all interaction during a pending command", () => {
  const html = markup([{ type: "play_card", card: hand.id }, { type: "draw_only" }], false, true);
  expect(html).not.toContain("<button");
  expect(html).toContain(hand.name);
  expect(html).toContain("Actions paused.");
});

it("gives regions accessible names, a stable board focus destination and an atomic prompt", () => {
  const html = markup([{ type: "play_card", card: hand.id }]);
  expect(html).toMatch(/<section class="board-region" aria-labelledby="[^"]+"/);
  expect(html).toMatch(/<h3 id="[^"]+" tabindex="-1">Game board<\/h3>/);
  const promptId = html.match(
    /<p class="board-prompt" id="([^"]+)" role="status" aria-live="polite" aria-atomic="true"/,
  )?.[1];
  expect(promptId).toBeTruthy();
  expect(html).toContain(`aria-label="Table cards" aria-describedby="${promptId}"`);
  expect(html).toContain(`aria-label="Your hand" aria-describedby="${promptId}"`);
  expect(html).not.toContain('class="decision-area"');
});

it("exposes Go and Stop as explicit native action buttons only when offered", () => {
  const html = markup([{ type: "go" }, { type: "stop" }]);
  expect(html.match(/data-testid="legal-action"/g)).toHaveLength(2);
  expect(html).toContain(">Go</button>");
  expect(html).toContain(">Stop</button>");
  expect(html).toContain("Choose Go or Stop.");
});
