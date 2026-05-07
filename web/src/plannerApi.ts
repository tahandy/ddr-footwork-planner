import type { PlannerJob, PlannerPresetsResponse, PlannerSettings } from "./types";

export async function fetchPlannerPresets(): Promise<PlannerPresetsResponse> {
  const response = await fetch("/api/planner/presets");
  if (!response.ok) {
    throw new Error(`Failed to load planner presets: ${response.status}`);
  }
  return response.json() as Promise<PlannerPresetsResponse>;
}

export function buildAnalyzePayload(smText: string, singleChartIndex: number, settings: PlannerSettings) {
  return {
    smText,
    singleChartIndex,
    settings,
  };
}

export async function startPlannerAnalysis(
  smText: string,
  singleChartIndex: number,
  settings: PlannerSettings,
): Promise<string> {
  const response = await fetch("/api/planner/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildAnalyzePayload(smText, singleChartIndex, settings)),
  });
  if (!response.ok) {
    throw new Error(`Failed to start analysis: ${response.status}`);
  }
  const body = (await response.json()) as { jobId: string };
  return body.jobId;
}

export async function fetchPlannerJob(jobId: string): Promise<PlannerJob> {
  const response = await fetch(`/api/planner/jobs/${encodeURIComponent(jobId)}`);
  if (!response.ok) {
    throw new Error(`Failed to load planner job: ${response.status}`);
  }
  return response.json() as Promise<PlannerJob>;
}
