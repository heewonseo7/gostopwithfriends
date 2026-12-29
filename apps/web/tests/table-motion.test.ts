import { describe, expect, it } from "vitest";
import { capturedMatch, planCardFlights, tableTiming, pickupAt } from "../lib/table-motion.ts";
import type { TurnFeedback } from "../lib/turn-feedback.ts";

const event: TurnFeedback = {
  id: "turn-2",
  actor: "a",
  action: "play_card",
  played: ["hwatu-01-1"],
  drawn: "hwatu-02-1",
  claimed: [],
  stockBonuses: [],
  revealed: [],
  specials: [],
  transfers: [],
  captures: [{ player: "a", cards: ["hwatu-01-1", "hwatu-02-1", "hwatu-01-2"] }],
  tableArrivals: [],
  nextPlayer: "b",
  goCount: null,
};

describe("confirmed card flight planning", () => {
  it("leaves a beat after the stock flips and releases both halves of a pair together", () => {
    const bonuses = { ...event, stockBonuses: ["bonus-1", "bonus-2"] };
    const flights = planCardFlights(bonuses);
    const flip = flights.find((f) => f.card === event.drawn)!;
    const pickup = flights.find((f) => f.kind === "capture")!;
    expect(pickup.delay - flip.delay - tableTiming.landing).toBeGreaterThanOrEqual(150);
    expect(pickup.delay).toBe(pickupAt(bonuses));
    expect(pickup.delay + tableTiming.collect).toBeLessThan(1550);
    expect(pickupAt({ ...event, played: [], drawn: null })).toBeLessThan(tableTiming.landing);
  });
  it("routes played and drawn cards through the field, with matched field cards moving to capture", () => {
    expect(planCardFlights(event)).toEqual([
      { card: "hwatu-01-1", actor: "a", origin: "hand", kind: "play", viaField: true, delay: 0 },
      {
        card: "hwatu-02-1",
        actor: "a",
        origin: "stock",
        kind: "draw",
        viaField: true,
        delay: tableTiming.drawAt,
      },
      {
        card: "hwatu-01-2",
        actor: "a",
        origin: "previous",
        kind: "capture",
        viaField: false,
        delay: tableTiming.collectAt,
      },
    ]);
  });
  it("does not duplicate a played or drawn card captured in the same revision", () => {
    const cards = planCardFlights(event).map((flight) => flight.card);
    expect(new Set(cards).size).toBe(cards.length);
  });
  it("does not route unmatched arrivals through a capture or animate revealed private hand cards", () => {
    const flights = planCardFlights({ ...event, captures: [], revealed: ["hwatu-03-1"] });
    expect(flights.every((flight) => !flight.viaField)).toBe(true);
    expect(flights.map((flight) => flight.card)).not.toContain("hwatu-03-1");
  });
  it("moves transferred pi directly from its previous public position", () => {
    const card = "hwatu-05-3";
    const flights = planCardFlights({
      ...event,
      played: [],
      drawn: null,
      captures: [{ player: "a", cards: [card] }],
      transfers: [{ from: "b", to: "a", cards: [card], units: 1, reason: "jjok" }],
    });
    expect(flights).toEqual([
      { card, actor: "a", origin: "previous", kind: "transfer", viaField: false, delay: 105 },
    ]);
  });
  it("does not replay the card play or stock draw for a decision alone", () => {
    expect(
      planCardFlights({ ...event, action: "go", played: [], drawn: null, captures: [] }),
    ).toEqual([]);
  });
});

it("animates through the chosen member of a pair, never a different month or an unclaimed card", () => {
  const field = new Set(["hwatu-01-3", "hwatu-01-2", "hwatu-02-3"]);
  expect(capturedMatch("hwatu-01-1", field, event)).toBe("hwatu-01-2");
  expect(capturedMatch("hwatu-02-1", field, event)).toBeUndefined();
  expect(capturedMatch("hwatu-01-1", new Set(["hwatu-01-3"]), event)).toBeUndefined();
});
