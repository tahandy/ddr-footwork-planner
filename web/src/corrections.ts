import { chartLabel } from "./simfile";
import type {
  FootworkCorrectionExport,
  LoadedPackage,
  PlannerAnnotation,
  PlannerCorrection,
  PlannerSettings,
  SimChart,
  Simfile,
} from "./types";

export interface BuildCorrectionExportInput {
  loaded: LoadedPackage;
  chart: SimChart;
  singleChartIndex: number;
  settingsUsed: PlannerSettings;
  annotations: PlannerAnnotation[];
  corrections: PlannerCorrection[];
}

export async function buildCorrectionExport(input: BuildCorrectionExportInput): Promise<FootworkCorrectionExport> {
  return {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    source: {
      kind: "sm",
      packageName: input.loaded.packageName,
      fileName: input.loaded.smFileName,
      zipEntry: input.loaded.smZipEntry,
      sha256: await sha256Hex(input.loaded.smText),
      text: input.loaded.smText,
    },
    chart: {
      singleChartIndex: input.singleChartIndex,
      stepType: input.chart.stepType,
      description: input.chart.description,
      difficulty: input.chart.difficulty,
      meter: input.chart.meter,
      title: nonEmpty(input.loaded.simfile.tags.TITLE),
      artist: nonEmpty(input.loaded.simfile.tags.ARTIST),
    },
    planner: {
      settingsUsed: input.settingsUsed,
      annotations: input.annotations,
    },
    corrections: [...input.corrections].sort((a, b) => {
      if (a.eventIndex !== b.eventIndex) {
        return a.eventIndex - b.eventIndex;
      }
      return a.panel.localeCompare(b.panel);
    }),
  };
}

export function correctionExportFileName(simfile: Simfile, chart: SimChart): string {
  const title = simfile.tags.TITLE || "chart";
  return `${sanitizeFilePart(title)}-${sanitizeFilePart(chartLabel(chart))}-footwork-corrections.json`;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function sanitizeFilePart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9._-]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 80) || "chart";
}
