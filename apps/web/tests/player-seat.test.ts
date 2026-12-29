import { Scenery } from "../components/seasonal-mat.tsx";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  applyMatchAction,
  createMatch,
  getMatchActions,
  getMatchView,
} from "../../../packages/engine/src/match.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { GameScreen } from "../features/game/game-screen.tsx";
import { LocalSeat } from "../components/table-style.tsx";
import { PlayerSeat } from "../features/game/player-seat.tsx";

function fixture(mode: "matgo" | "gostop") {
  const players = mode === "matgo" ? ["a", "b"] : ["a", "b", "c"];
  const self = "b";
  let seed = 4137;
  const match = createMatch({ mode, players, roundLimit: 2, initialDealer: self }, (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % limit;
  });
  const room: RoomSnapshot = {
    roomId: "room",
    roomCode: "ABCDEF",
    roomRevision: 1,
    settings: { mode, roundLimit: 2, bonusCards: false },
    phase: match.phase,
    failureReason: null,
    clock: null,
    forfeit: null,
    host: players[0]!,
    players,
    disconnected: [],
    self,
    contributed: [],
    acknowledged: [],
    readyNext: [],
    commitment: null,
    manifest: null,
    manifestHash: null,
    view: getMatchView(match, self),
  };
  return { match, room };
}

it.each(["matgo", "gostop"] as const)(
  "positions the local %s player below the board and rotates opponents",
  (mode) => {
    const { room } = fixture(mode);
    const html = renderToStaticMarkup(
      createElement(GameScreen, { room, busy: false, send: () => false, feedback: null }),
    );
    expect(
      [...html.matchAll(/data-testid="player-seat" data-player-id="([^"]+)"/g)].map((m) => m[1]),
    ).toEqual(mode === "matgo" ? ["a", "b"] : ["c", "a", "b"]);
    expect(html.indexOf('data-testid="opponent-seats"')).toBeLessThan(
      html.indexOf('aria-label="Table cards"'),
    );
    expect(html.indexOf('data-self="true"')).toBeGreaterThan(
      html.indexOf('aria-label="Table cards"'),
    );
    expect(html).toContain("Captured cards &amp; scoring details");
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  },
);

it.each(["matgo", "gostop"] as const)(
  "renders only the public count of each %s opponent's hidden cards",
  (mode) => {
    const { room, match } = fixture(mode);
    for (const id of room.players.filter((id) => id !== room.self)) {
      const html = renderToStaticMarkup(createElement(PlayerSeat, { room, id }));
      const count = room.view!.round.players.find((p) => p.id === id)!.handCount;
      expect(html.match(/data-side="back"/g)).toHaveLength(count);
      expect(html).not.toContain('data-side="front"');
      expect(html).not.toContain("data-card-id");
      expect(html).toContain(`aria-label="${count} cards in hand"`);
      for (const privateCard of getMatchView(match, id).round.hand) {
        expect(html).not.toContain(privateCard);
      }
    }
    const own = renderToStaticMarkup(createElement(PlayerSeat, { room, id: room.self }));
    expect(own).not.toContain('data-side="back"');
  },
);

it.each(["matgo", "gostop"] as const)(
  "shows every public captured card in its owner's %s seat while preserving private hands",
  (mode) => {
    const { room, match } = fixture(mode);
    let state = match;
    // Play a sequence of legal turns using the real engine so every displayed capture
    // comes from an authoritative snapshot, never a synthetic hand or guessed score.
    for (let step = 0; step < 14 && state.phase === "playing"; step++) {
      const actor = state.round.board.currentPlayer;
      const actions = getMatchActions(state, actor);
      const action = actions.find((option) => option.type === "play_card") ?? actions[0]!;
      state = applyMatchAction(state, actor, state.revision, action);
    }
    const updated: RoomSnapshot = {
      ...room,
      phase: state.phase,
      view: getMatchView(state, room.self),
    };
    const round = updated.view!.round;
    expect(round.players.some((player) => player.captured.length > 0)).toBe(true);
    for (const player of round.players) {
      const html = renderToStaticMarkup(
        createElement(PlayerSeat, {
          room: updated,
          id: player.id,
          arrivals: new Set(player.captured.slice(0, 1)),
        }),
      );
      const cards = [
        ...html.matchAll(/data-testid="seat-capture-card" data-card-id="([^"]+)"/g),
      ].map((match) => match[1]);
      expect(cards.slice().sort()).toEqual([...player.captured].sort());
      expect(html.match(/data-category="/g)).toHaveLength(4);
      if (player.captured.length) expect(html).toContain("card-arrival-animate");
      if (player.id !== room.self) {
        expect(html.match(/data-side="back"/g)?.length ?? 0).toBe(player.handCount);
        for (const privateCard of getMatchView(state, player.id).round.hand) {
          expect(html).not.toContain(privateCard);
        }
      }
    }
  },
);

it("uses the three public characters for practice seats even without a deck manifest", () => {
  const { room } = fixture("gostop");
  const practice = { ...room, botPlayers: ["a", "c"] };
  for (const [id, asset] of [
    ["a", "crane"],
    ["b", "warbler"],
    ["c", "fawn"],
  ] as const) {
    const html = renderToStaticMarkup(createElement(PlayerSeat, { room: practice, id }));
    expect(html).toContain("/assets/characters/" + asset + ".svg");
  }
});

it("applies a preset only to this player's seat and keeps the same anonymous backs", () => {
  const { room } = fixture("gostop");
  for (const id of room.players) {
    const seat = createElement(PlayerSeat, { room, id });
    const original = renderToStaticMarkup(seat);
    const customized = renderToStaticMarkup(
      createElement(LocalSeat.Provider, { value: { portrait: "deer", open: () => {} } }, seat),
    );
    if (id === room.self) expect(customized).toContain('data-motif="deer"');
    else expect(customized).toBe(original);
  }
});

it("uses the seasonal illustration only on the local seat", () => {
  const { room } = fixture("gostop");
  for (const id of room.players) {
    const html = renderToStaticMarkup(
      createElement(
        LocalSeat.Provider,
        { value: { portrait: "autumn", open: () => {} } },
        createElement(PlayerSeat, { id, room }),
      ),
    );
    expect(html.includes('data-companion="autumn"')).toBe(id === room.self);
    expect(html.includes('data-motif="autumn"')).toBe(id === room.self);
  }
});
it("matches local bot names to the scene without renaming human visitors", () => {
  const { room } = fixture("gostop");
  const render = (id: string, botPlayers: string[]) =>
    renderToStaticMarkup(
      createElement(
        LocalSeat.Provider,
        { value: { portrait: "spring", visitors: ["summer", "autumn"], open: () => {} } },
        createElement(PlayerSeat, { id, room: { ...room, botPlayers } }),
      ),
    );
  expect(render("a", ["a", "c"])).toContain('aria-label="Bori · Bot"');
  expect(render("c", ["a", "c"])).toContain('aria-label="Dali · Bot"');
  expect(render("a", [])).toContain('aria-label="Player 1"');
  expect(render("a", [])).toContain('data-companion="summer"');
});

it.each(["matgo", "gostop"] as const)(
  "keeps the illustrated %s table's card backs private and respects motion settings",
  (mode) => {
    const { room, match } = fixture(mode);
    const game = createElement(GameScreen, {
      room,
      busy: false,
      send: () => false,
      feedback: null,
    });
    const html = renderToStaticMarkup(
      createElement(
        Scenery.Provider,
        { value: { season: "spring", choose: () => {}, motion: false } },
        createElement(
          LocalSeat.Provider,
          { value: { portrait: "spring", visitors: ["summer", "autumn"], open: () => {} } },
          game,
        ),
      ),
    );
    expect(html).toContain('data-illustrated="true"');
    expect(html).toContain('data-still="true"');
    expect(html).toContain('data-companion="spring"');
    const others = room.players.filter((id) => id !== room.self);
    let count = 1; // The shared stock is face down too.
    for (const id of others) {
      const { hand } = getMatchView(match, id).round;
      count += hand.length;
      for (const card of hand) expect(html).not.toContain(card);
    }
    expect(html.match(/data-side="back"/g)).toHaveLength(count);
    expect(html.match(/src="\/assets\/mochi\/plum-back.svg"/g)).toHaveLength(count);
    const classic = renderToStaticMarkup(game);
    expect(classic).not.toContain("plum-back.svg");
    expect(classic).not.toContain("data-illustrated");
  },
);
