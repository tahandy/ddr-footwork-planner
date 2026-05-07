import { describe, expect, it } from "vitest";
import { clampRepeatRange, initialRepeatRange, secondsToX, xToSeconds } from "../src/timelineMath";

describe("timeline math", () => {
  it("maps between seconds and x positions", () => {
    expect(secondsToX(30, 120, 400)).toBe(100);
    expect(xToSeconds(300, 120, 400)).toBe(90);
  });

  it("initializes repeat bounds to the full duration", () => {
    expect(initialRepeatRange(142.5)).toEqual({ start: 0, end: 142.5 });
  });

  it("clamps repeat handles so they stay ordered and within duration", () => {
    expect(clampRepeatRange("repeatStart", 90, { start: 10, end: 60 }, 120)).toEqual({ start: 60, end: 60 });
    expect(clampRepeatRange("repeatEnd", -10, { start: 20, end: 80 }, 120)).toEqual({ start: 20, end: 20 });
    expect(clampRepeatRange("repeatEnd", 140, { start: 20, end: 80 }, 120)).toEqual({ start: 20, end: 120 });
  });
});
