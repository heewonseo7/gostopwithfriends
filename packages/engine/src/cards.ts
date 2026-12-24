export type CardCategory = "gwang" | "yeol" | "tti" | "pi";
export type CardTag = "hongdan" | "chodan" | "cheongdan" | "godori" | "rain" | "cup";

export interface Card {
  readonly id: string;
  readonly month: number;
  readonly name: string;
  readonly category: CardCategory;
  readonly tags: readonly CardTag[];
  readonly piValue: 0 | 1 | 2 | 3;
  readonly alternatePiValue: 0 | 2;
  readonly artwork: string;
}

type CardSpec = readonly [
  name: string,
  category: CardCategory,
  tags?: readonly CardTag[],
  piValue?: 0 | 1 | 2,
  alternatePiValue?: 2,
];

const months: readonly (readonly CardSpec[])[] = [
  [
    ["Pine and crane", "gwang"],
    ["Pine poetry ribbon", "tti", ["hongdan"]],
    ["Pine plain 1", "pi"],
    ["Pine plain 2", "pi"],
  ],
  [
    ["Plum and bird", "yeol", ["godori"]],
    ["Plum poetry ribbon", "tti", ["hongdan"]],
    ["Plum plain 1", "pi"],
    ["Plum plain 2", "pi"],
  ],
  [
    ["Cherry and curtain", "gwang"],
    ["Cherry poetry ribbon", "tti", ["hongdan"]],
    ["Cherry plain 1", "pi"],
    ["Cherry plain 2", "pi"],
  ],
  [
    ["Wisteria and bird", "yeol", ["godori"]],
    ["Wisteria red ribbon", "tti", ["chodan"]],
    ["Wisteria plain 1", "pi"],
    ["Wisteria plain 2", "pi"],
  ],
  [
    ["Iris and bridge", "yeol"],
    ["Iris red ribbon", "tti", ["chodan"]],
    ["Iris plain 1", "pi"],
    ["Iris plain 2", "pi"],
  ],
  [
    ["Peony and butterflies", "yeol"],
    ["Peony blue ribbon", "tti", ["cheongdan"]],
    ["Peony plain 1", "pi"],
    ["Peony plain 2", "pi"],
  ],
  [
    ["Bush clover and boar", "yeol"],
    ["Bush clover red ribbon", "tti", ["chodan"]],
    ["Bush clover plain 1", "pi"],
    ["Bush clover plain 2", "pi"],
  ],
  [
    ["Grass and moon", "gwang"],
    ["Grass and geese", "yeol", ["godori"]],
    ["Grass plain 1", "pi"],
    ["Grass plain 2", "pi"],
  ],
  [
    ["Chrysanthemum and cup", "yeol", ["cup"], 0, 2],
    ["Chrysanthemum blue ribbon", "tti", ["cheongdan"]],
    ["Chrysanthemum plain 1", "pi"],
    ["Chrysanthemum plain 2", "pi"],
  ],
  [
    ["Maple and deer", "yeol"],
    ["Maple blue ribbon", "tti", ["cheongdan"]],
    ["Maple plain 1", "pi"],
    ["Maple plain 2", "pi"],
  ],
  [
    ["Paulownia and phoenix", "gwang"],
    ["Paulownia plain 1", "pi"],
    ["Paulownia plain 2", "pi"],
    ["Paulownia double plain", "pi", [], 2],
  ],
  [
    ["Rain and umbrella", "gwang", ["rain"]],
    ["Rain and swallow", "yeol", ["rain"]],
    ["Rain red ribbon", "tti", ["rain"]],
    ["Rain double plain", "pi", ["rain"], 2],
  ],
];

export const CARDS: readonly Card[] = Object.freeze(
  months.flatMap((specs, m) =>
    specs.map(([name, category, tags = [], piValue, alternatePiValue = 0], n): Card => {
      const id = `hwatu-${String(m + 1).padStart(2, "0")}-${n + 1}`;
      return Object.freeze({
        id,
        month: m + 1,
        name,
        category,
        tags: Object.freeze([...tags]),
        piValue: category === "pi" ? (piValue ?? 1) : 0,
        alternatePiValue: alternatePiValue === 2 ? 2 : 0,
        artwork: `${id}.svg`,
      });
    }),
  ),
);

export type CardId = Card["id"];
export const CARD_IDS: readonly CardId[] = Object.freeze(CARDS.map((card) => card.id));
export const BONUS_CARDS: readonly Card[] = Object.freeze(
  ([2, 3] as const).map((value): Card =>
    Object.freeze({
      id: `bonus-pi-${value}`,
      month: 0,
      name: `${value}-pi bonus`,
      category: "pi",
      tags: Object.freeze([]),
      piValue: value,
      alternatePiValue: 0,
      artwork: `bonus-pi-${value}.svg`,
    }),
  ),
);
export const BONUS_CARD_IDS: readonly CardId[] = Object.freeze(BONUS_CARDS.map((c) => c.id));
const registry = new Map([...CARDS, ...BONUS_CARDS].map((card) => [card.id, card]));

export function isBonusCard(id: CardId): boolean {
  return BONUS_CARD_IDS.includes(id);
}

export function isCardId(id: string): id is CardId {
  return registry.has(id);
}

export function getCard(id: CardId): Card {
  const card = registry.get(id);
  if (!card) throw new Error(`Unknown card: ${id}`);
  return card;
}
