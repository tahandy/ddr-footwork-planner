import { describe, expect, it } from "vitest";
import { buildCorrectionExport, correctionExportFileName, sha256Hex } from "../src/corrections";
import type { LoadedPackage, PlannerAnnotation, PlannerCorrection, PlannerSettings, SimChart } from "../src/types";

describe("correction exports", () => {
  it("builds a self-contained correction export with bundled sm text", async () => {
    const smText = "#TITLE:Example;\n#ARTIST:Tester;\n#NOTES:dance-single::Hard:7:0:1000;";
    const loaded: LoadedPackage = {
      simfile: {
        tags: { TITLE: "Example", ARTIST: "Tester" },
        charts: [],
      },
      smText,
      smFileName: "Example.sm",
      smZipEntry: "Pack/Example.sm",
      packageName: "Pack.zip",
      dispose: () => undefined,
    };
    const chart: SimChart = {
      stepType: "dance-single",
      description: "",
      difficulty: "Hard",
      meter: "7",
      radar: "0",
      noteData: "1000",
    };
    const settings: PlannerSettings = {
      preset: "standard",
      profile: "standard",
      allowBrackets: true,
      beamSize: 1000,
      costMargin: 75,
    };
    const annotations: PlannerAnnotation[] = [
      {
        eventIndex: 0,
        beat: 0,
        row: "1000",
        panels: [{ panel: "Left", foot: "L" }],
        actionType: "tap",
        stepCost: 0,
        totalCost: 0,
      },
    ];
    const corrections: PlannerCorrection[] = [
      {
        eventIndex: 0,
        beat: 0,
        row: "1000",
        panel: "Left",
        plannerFoot: "L",
        correctedFoot: "R",
      },
    ];

    const exported = await buildCorrectionExport({
      loaded,
      chart,
      singleChartIndex: 2,
      settingsUsed: settings,
      annotations,
      corrections,
    });

    expect(exported.source.text).toBe(smText);
    expect(exported.source.sha256).toBe(await sha256Hex(smText));
    expect(exported.source.fileName).toBe("Example.sm");
    expect(exported.source.zipEntry).toBe("Pack/Example.sm");
    expect(exported.chart.singleChartIndex).toBe(2);
    expect(exported.planner.annotations).toEqual(annotations);
    expect(exported.corrections).toEqual(corrections);
  });

  it("uses stable correction export filenames", () => {
    const fileName = correctionExportFileName(
      { tags: { TITLE: "Song: Name!" }, charts: [] },
      {
        stepType: "dance-single",
        description: "",
        difficulty: "Challenge",
        meter: "12",
        radar: "",
        noteData: "",
      },
    );

    expect(fileName).toBe("song-name-challenge-12-footwork-corrections.json");
  });
});
