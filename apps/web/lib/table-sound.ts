import { pickupAt, tableTiming } from "./table-motion.ts";
import type { TurnFeedback } from "./turn-feedback.ts";

// One local PCM strip. Each hit includes its natural decay and a small gap.
export const samples = {
  slap: [0, 0.12],
  tap: [0.12, 0.12],
  flick: [0.24, 0.12],
  knock: [0.36, 0.12],
  slide: [0.48, 0.32],
} as const;
export type Cue = {
  sample: keyof typeof samples;
  delay: number;
  level: number;
  rate: number;
};

export function tableCues(feedback: TurnFeedback | null, dealId: string | null): Cue[] {
  if (dealId)
    return [
      { sample: "slide", delay: 0, level: 0.22, rate: 1.05 },
      ...Array.from({ length: 5 }, (_, i): Cue => ({
        sample: i % 2 ? "flick" : "tap",
        delay: tableTiming.deal - 72 + i * 98,
        level: 0.22,
        rate: 1.05 + i * 0.06,
      })),
    ];
  if (!feedback) return [];
  if (feedback.action === "go")
    return [
      { sample: "tap", delay: 0, level: 0.46, rate: 0.94 },
      { sample: "slap", delay: 95, level: 0.52, rate: 1.14 },
    ];
  if (feedback.action === "stop")
    return [
      { sample: "knock", delay: 0, level: 0.69, rate: 0.78 },
      { sample: "slide", delay: 85, level: 0.18, rate: 0.94 },
    ];

  const cues: Cue[] = [];
  const count = feedback.played.length + feedback.claimed.length;
  const captured = feedback.captures.some((capture) => capture.cards.length);
  // Line up with the landing on the field and the delayed flip of the stock.
  for (let i = 0; i < count; i++)
    cues.push({
      sample: i % 2 ? "tap" : captured ? "slap" : "knock",
      delay: tableTiming.landing + i * tableTiming.stagger,
      level: count > 1 ? 0.41 : 0.58,
      rate: 0.9 + i * 0.09,
    });
  if (feedback.drawn)
    cues.push({
      sample: "flick",
      delay:
        tableTiming.drawAt +
        tableTiming.landing +
        feedback.stockBonuses.length * tableTiming.stagger,
      level: 0.39,
      rate: 1.14,
    });
  if (captured)
    cues.push({
      sample: "slide",
      delay: pickupAt(feedback),
      level: 0.17,
      rate: 1.45,
    });
  if (feedback.specials.length)
    cues.push({
      sample: "tap",
      delay: pickupAt(feedback) + tableTiming.collect - 38,
      level: 0.47,
      rate: feedback.specials.some((s) => s.kind === "ppeok") ? 0.69 : 1.24,
    });
  return cues;
}

export const soundLevels = { off: "Off", soft: "Soft", full: "Full" } as const;
export type SoundLevel = keyof typeof soundLevels;

export function cueGain(level: SoundLevel, cue: Cue) {
  return level === "off" ? 0 : level === "soft" ? cue.level * 0.35 : cue.level;
}

// A single public example from the same sound strip as a capture.
export const previewSlap: Cue = { sample: "slap", delay: 0, level: 0.58, rate: 0.9 };
