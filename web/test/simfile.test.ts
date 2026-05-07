import { describe, expect, it } from "vitest";
import { classifyNoteQuantization } from "../src/quantization";
import { buildTimedChart, chartLabel, parseSmText, singleCharts, TimingMap } from "../src/simfile";

const SM = `#TITLE:Example;
#ARTIST:Tester;
#MUSIC:Example.ogg;
#OFFSET:0.125;
#BPMS:0.000=120.000,4.000=240.000;
#NOTES:
     dance-single:
     :
     Easy:
     5:
     0.0,0.0,0.0,0.0,0.0:
0000
1000
0100
0010
,
0001
0000
0000
0000
;
#NOTES:
     dance-double:
     :
     Easy:
     7:
     0.0,0.0,0.0,0.0,0.0:
00000000
;`;

describe("simfile parsing", () => {
  it("parses metadata and filters dance-single charts", () => {
    const simfile = parseSmText(SM);
    const singles = singleCharts(simfile);

    expect(simfile.tags.TITLE).toBe("Example");
    expect(simfile.tags.MUSIC).toBe("Example.ogg");
    expect(singles).toHaveLength(1);
    expect(chartLabel(singles[0])).toBe("Easy 5");
  });

  it("converts notes and timing lines", () => {
    const simfile = parseSmText(SM);
    const chart = singleCharts(simfile)[0];
    const timed = buildTimedChart(simfile, chart);

    expect(timed.notes).toHaveLength(4);
    expect(timed.notes[0].beat).toBe(1);
    expect(timed.notes[0].quantization).toBe("4th");
    expect(timed.timingLines.some((line) => line.kind === "measure")).toBe(true);
  });

  it("applies offset and bpm changes to beat timing", () => {
    const timing = new TimingMap(parseSmText(SM).tags);

    expect(timing.secondsAtBeat(0)).toBeCloseTo(-0.125);
    expect(timing.secondsAtBeat(4)).toBeCloseTo(1.875);
    expect(timing.secondsAtBeat(8)).toBeCloseTo(2.875);
  });

  it("classifies common DDR note quantizations", () => {
    expect(classifyNoteQuantization(0)).toBe("4th");
    expect(classifyNoteQuantization(0.5)).toBe("8th");
    expect(classifyNoteQuantization(1 / 3)).toBe("12th");
    expect(classifyNoteQuantization(0.25)).toBe("16th");
    expect(classifyNoteQuantization(1 / 6)).toBe("24th");
  });
});
