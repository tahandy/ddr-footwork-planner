export interface RepeatRange {
  start: number;
  end: number;
}

export type TimelineDragTarget = "playhead" | "repeatStart" | "repeatEnd";

export function secondsToRatio(seconds: number, duration: number): number {
  if (duration <= 0) {
    return 0;
  }
  return clamp(seconds / duration, 0, 1);
}

export function ratioToSeconds(ratio: number, duration: number): number {
  return clamp(ratio, 0, 1) * Math.max(0, duration);
}

export function secondsToX(seconds: number, duration: number, width: number): number {
  return secondsToRatio(seconds, duration) * Math.max(0, width);
}

export function xToSeconds(x: number, duration: number, width: number): number {
  if (width <= 0) {
    return 0;
  }
  return ratioToSeconds(x / width, duration);
}

export function clampRepeatRange(
  target: TimelineDragTarget,
  value: number,
  range: RepeatRange,
  duration: number,
): RepeatRange {
  const safeDuration = Math.max(0, duration);
  if (target === "repeatStart") {
    return { start: clamp(value, 0, range.end), end: clamp(range.end, 0, safeDuration) };
  }
  if (target === "repeatEnd") {
    return { start: clamp(range.start, 0, safeDuration), end: clamp(value, range.start, safeDuration) };
  }
  return range;
}

export function initialRepeatRange(duration: number): RepeatRange {
  return { start: 0, end: Math.max(0, duration) };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
