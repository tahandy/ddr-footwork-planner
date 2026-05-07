import type { NoteQuantization } from "./types";

const EPSILON = 1e-6;

export function classifyNoteQuantization(beat: number): NoteQuantization {
  const measureBeat = positiveModulo(beat, 4);
  for (const [denominator, label] of [
    [4, "4th"],
    [8, "8th"],
    [12, "12th"],
    [16, "16th"],
    [24, "24th"],
    [32, "32nd"],
  ] as const) {
    const step = 4 / denominator;
    const nearest = Math.round(measureBeat / step) * step;
    if (Math.abs(measureBeat - nearest) < EPSILON) {
      return label;
    }
  }
  return "other";
}

function positiveModulo(value: number, modulus: number) {
  return ((value % modulus) + modulus) % modulus;
}
