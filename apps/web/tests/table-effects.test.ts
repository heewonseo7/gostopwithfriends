import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TableMoment } from "../features/game/table-moment.tsx";
import { tableCues, samples, previewSlap, cueGain } from "../lib/table-sound.ts";
import { planCardFlights, tableTiming } from "../lib/table-motion.ts";
import { seatExpression } from "../lib/companions.ts";
import { seatReaction, tableMoment } from "../lib/table-moments.ts";
import { specialLabels, type TurnFeedback } from "../lib/turn-feedback.ts";

const play: TurnFeedback = {
  id: "first",
  actor: "a",
  action: "play_card",
  played: ["hwatu-01-1"],
  drawn: "hwatu-02-1",
  claimed: [],
  stockBonuses: [],
  revealed: [],
  specials: [],
  transfers: [],
  captures: [],
  tableArrivals: [],
  nextPlayer: "b",
  goCount: null,
};
const pending = {
  ...play,
  action: "choose_match" as const,
  played: [],
  drawn: null,
  captures: [{ player: "a", cards: ["hwatu-02-1", "hwatu-02-3"] }],
};
describe("card sounds", () => {
  it("attenuates the same preview, deal and capture samples without changing timing", () => {
    const captured = { ...play, captures: pending.captures };
    const hit = tableCues(captured, null)[0]!;
    expect({ ...hit, delay: 0 }).toEqual(previewSlap);
    for (const cue of [previewSlap, ...tableCues(captured, null), ...tableCues(null, "deal")]) {
      const before = { ...cue };
      expect(cueGain("off", cue)).toBe(0);
      expect(cueGain("soft", cue)).toBeCloseTo(cue.level * 0.35);
      expect(cueGain("full", cue)).toBe(cue.level);
      expect(cue).toEqual(before);
    }
  });
  it("keeps the five samples within the local mono WAV", () => {
    const data = readFileSync(new URL("../public/assets/audio/hwatu.wav", import.meta.url));
    expect(data.toString("ascii", 8, 12)).toBe("WAVE");
    expect(data.readUInt16LE(22)).toBe(1);
    const rate = data.readUInt32LE(24);
    for (const [offset, duration] of Object.values(samples)) {
      const start = 44 + Math.round(offset * rate) * 2;
      const end = start + Math.round(duration * rate) * 2;
      expect(end).toBeLessThanOrEqual(data.length);
      expect(data.subarray(start, end).some((byte) => byte !== 0)).toBe(true);
    }
  });
  it("keeps resync and passive state silent and limits even a full deal", () => {
    expect(tableCues(null, null)).toEqual([]);
    expect(tableCues(null, "deal")).toHaveLength(6);
    expect(tableCues(null, "deal").every((c) => c.delay < 800)).toBe(true);
  });
  it("times the hand first, followed by the stock, with no fresh slap on a draw choice", () => {
    const first = tableCues(play, null);
    expect(first.map((c) => c.sample)).toEqual(["knock", "flick"]);
    expect(first.map((cue) => cue.delay)).toEqual(
      planCardFlights(play).map((flight) => flight.delay + tableTiming.landing),
    );
    expect(tableCues(pending, null).map((c) => c.sample)).toEqual(["slide"]);
  });
  it("uses one hit per bomb card and a distinct Stop cadence", () => {
    const bomb = tableCues(
      {
        ...play,
        played: ["hwatu-02-1", "hwatu-02-2", "hwatu-02-3"],
        action: "bomb",
        specials: [{ kind: "bomb", piReward: 1, month: 2 }],
      },
      null,
    );
    expect(
      bomb.filter((c) => c.delay <= tableTiming.landing + 2 * tableTiming.stagger),
    ).toHaveLength(3);
    expect(tableCues({ ...pending, action: "stop" }, null)).not.toEqual(
      tableCues({ ...pending, action: "go" }, null),
    );
  });
});
describe("public reactions", () => {
  it("uses public turn, capture, transfer and outcome signals for companion expressions", () => {
    const face = (event: TurnFeedback | null, active = false) =>
      seatExpression(seatReaction(event, "a", false), active, false);
    expect(face(null)).toBe("idle");
    expect(face(null, true)).toBe("thinking");
    expect(face(pending)).toBe("happy");
    expect(face({ ...pending, actor: "b" })).toBe("idle");
    expect(face({ ...play, action: "go" })).toBe("celebrating");
    expect(face({ ...play, specials: [{ kind: "ppeok", piReward: 0, month: 1 }] })).toBe(
      "surprised",
    );
    expect(
      face({
        ...play,
        actor: "b",
        transfers: [{ from: "a", to: "b", cards: ["hwatu-01-3"], units: 1, reason: "jjok" }],
      }),
    ).toBe("annoyed");
    expect(seatExpression(null, true, false, undefined, true)).toBe("determined");
    expect(seatExpression(null, true, true)).toBe("sleeping");
    expect(seatExpression(null, false, false, "win")).toBe("celebrating");
    expect(seatExpression(null, false, false, "loss")).toBe("sad");
  });
  it("avoids inventing dialogue for a human and shows the actual transferred units", () => {
    const event = {
      ...pending,
      captures: [{ player: "a", cards: ["hwatu-01-1", "hwatu-01-2", "hwatu-02-1", "hwatu-02-3"] }],
      transfers: [{ from: "b", to: "a", cards: ["hwatu-11-4"], units: 2, reason: "jjok" as const }],
    };
    expect(seatReaction(event, "a", false)?.label).toBe("4 cards");
    expect(seatReaction(event, "a", true)?.label).toBe("Nice!");
    expect(seatReaction(event, "b", false)?.label).toBe("−2 Pi");
    expect(seatReaction(event, "c", true)).toBeNull();
    expect(seatReaction(null, "a", true)).toBeNull();
  });
  it.each(Object.keys(specialLabels) as (keyof typeof specialLabels)[])(
    "shows a bilingual stamp for %s",
    (kind) => {
      const event: TurnFeedback = { ...play, specials: [{ kind, piReward: 0, month: 1 }] };
      const html = renderToStaticMarkup(createElement(TableMoment, { event }));
      expect(html).toContain('data-move="' + kind + '"');
      for (const text of specialLabels[kind].split(" · ")) expect(html).toContain(text);
      expect(html).not.toContain("hwatu-");
    },
  );
  it("does not invent a special move on ordinary turns or resumed games", () => {
    expect(tableMoment(play)).toBeNull();
    expect(tableMoment(null)).toBeNull();
    expect(tableMoment({ ...play, action: "go" })?.korean).toBe("고");
  });
});
