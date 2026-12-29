// The three scenes share one piece of artwork. Clip inside the white gutters.
export const environments = {
  spring: {
    name: "Spring",
    title: "Cherry blossom courtyard",
    companion: "Tiger cub",
    x: 4,
    portrait: { x: 369, y: 265, size: 158 },
    felt: "#075da8",
    rail: "#103760",
    accent: "#ffc2c8",
  },
  summer: {
    name: "Summer",
    title: "Lotus pond",
    companion: "Tree frog",
    x: 518,
    portrait: { x: 624, y: 283, size: 142 },
    felt: "#0284b8",
    rail: "#07465b",
    accent: "#bde69d",
  },
  autumn: {
    name: "Autumn",
    title: "Autumn moon festival",
    companion: "Moon rabbit",
    x: 1032,
    portrait: { x: 1433, y: 252, size: 145 },
    felt: "#103d94",
    rail: "#152952",
    accent: "#ffbe75",
  },
} as const;

export type Season = keyof typeof environments;
export const seasons = Object.keys(environments) as Season[];
export const mat = {
  src: "/assets/environments/seasons.png",
  width: 1536,
  height: 1024,
  panel: 500,
} as const;

export function readSeason(value: string | null): Season | "classic" {
  if (value === "classic") return value;
  return value && Object.hasOwn(environments, value) ? (value as Season) : "spring";
}
export function paperPosition(season: Season) {
  return (100 * environments[season].x) / (mat.width - mat.panel) + "%";
}

export function seasonPortrait(season: Season) {
  const { x, y, size } = environments[season].portrait;
  const left = (x - size / 2) / (mat.width - size);
  const top = (y - size / 2) / (mat.height - size);
  return {
    backgroundImage: 'url("' + mat.src + '")',
    backgroundSize: (100 * mat.width) / size + "% auto",
    backgroundPosition: 100 * left + "% " + 100 * top + "%",
  };
}
