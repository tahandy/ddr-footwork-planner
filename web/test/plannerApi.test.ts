import { describe, expect, it } from "vitest";
import { buildAnalyzePayload } from "../src/plannerApi";

describe("planner API client", () => {
  it("builds analyze payload with selected single chart index and settings", () => {
    const payload = buildAnalyzePayload("#TITLE:Example;", 2, {
      preset: "technical",
      profile: "technical",
      allowBrackets: false,
      beamSize: 1200,
      costMargin: 40,
    });

    expect(payload).toEqual({
      smText: "#TITLE:Example;",
      singleChartIndex: 2,
      settings: {
        preset: "technical",
        profile: "technical",
        allowBrackets: false,
        beamSize: 1200,
        costMargin: 40,
      },
    });
  });
});
