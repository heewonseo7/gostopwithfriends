import { isCompanion, type Companion } from "./companions.ts";

type Trio = readonly [Companion, Companion, Companion];
export const environments = {
  spring: {
    name: "Spring",
    title: "Cherry blossom courtyard",
    friends: ["summer", "spring", "autumn"],
    felt: "#1c73ed",
    rail: "#123d97",
  },
  summer: {
    name: "Summer",
    title: "Lotus pond",
    friends: ["otter", "summer", "magpie"],
    felt: "#118679",
    rail: "#0a494c",
  },
  autumn: {
    name: "Autumn",
    title: "Autumn moon festival",
    friends: ["fox", "autumn", "bear"],
    felt: "#3a56b8",
    rail: "#212e6c",
  },
  winter: {
    name: "Winter",
    title: "Snowy hanok",
    friends: ["bear", "fox", "autumn"],
    felt: "#3876bc",
    rail: "#283f83",
  },
  jeju: {
    name: "Jeju",
    title: "Jeju coast",
    friends: ["magpie", "otter", "summer"],
    felt: "#05899f",
    rail: "#064569",
  },
  home: {
    name: "Home",
    title: "Cozy living room",
    friends: ["spring", "cat", "bear"],
    felt: "#32805d",
    rail: "#12443e",
  },
  market: {
    name: "Market",
    title: "Night market",
    friends: ["cat", "bear", "magpie"],
    felt: "#63479f",
    rail: "#302651",
  },
} as const satisfies Record<
  string,
  { name: string; title: string; friends: Trio; felt: string; rail: string }
>;

export type Season = keyof typeof environments;
export const seasons = Object.keys(environments) as Season[];
export function readSeason(value: string | null): Season | "classic" {
  if (value === "classic") return value;
  return value && Object.hasOwn(environments, value) ? (value as Season) : "spring";
}

// The middle friend represents this browser. Swap places if a side friend is pinned.
export function lineup(season: Season, pinned?: string | null): Trio {
  const [left, center, right] = environments[season].friends;
  if (!isCompanion(pinned)) return [left, center, right];
  return [pinned === left ? center : left, pinned, pinned === right ? center : right];
}
