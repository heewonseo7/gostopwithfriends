import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { createMatch, getMatchView } from "../../../packages/engine/src/match.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { GameScreen } from "../features/game/game-screen.tsx";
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
