export const PANELS = ["Left", "Down", "Up", "Right"] as const;
export type PanelName = (typeof PANELS)[number];

export const PANEL_BITS: Record<PanelName, number> = {
  Left: 1 << 0,
  Down: 1 << 1,
  Up: 1 << 2,
  Right: 1 << 3,
};

export interface TimingSegment {
  beat: number;
  value: number;
}

export interface NoteEvent {
  eventIndex: number;
  beat: number;
  second: number;
  row: string;
  mask: number;
  holdStartMask: number;
  holdEndMask: number;
  mineMask: number;
  measure: number;
  rowIndex: number;
  quantization: NoteQuantization;
}

export type NoteQuantization = "4th" | "8th" | "12th" | "16th" | "24th" | "32nd" | "other";

export interface TimingLine {
  beat: number;
  second: number;
  kind: "measure" | "beat";
  label: string;
}

export interface SimChart {
  stepType: string;
  description: string;
  difficulty: string;
  meter: string;
  radar: string;
  noteData: string;
}

export interface Simfile {
  tags: Record<string, string>;
  charts: SimChart[];
}

export interface TimedChart {
  chart: SimChart;
  notes: NoteEvent[];
  timingLines: TimingLine[];
  durationSeconds: number;
  maxBeat: number;
}

export interface ChartBundle {
  simfile: Simfile;
  chart: SimChart;
  timedChart: TimedChart;
  audioUrl?: string;
  packageName?: string;
}

export interface LoadedPackage {
  simfile: Simfile;
  smText: string;
  smFileName: string;
  smZipEntry?: string;
  audioUrl?: string;
  packageName: string;
  dispose: () => void;
}

export interface PlannerSettings {
  preset: string;
  profile: string;
  allowBrackets: boolean;
  beamSize: number;
  costMargin: number;
}

export interface PlannerPreset {
  id: string;
  label: string;
  settings: PlannerSettings;
}

export interface PlannerPresetsResponse {
  profiles: string[];
  presets: PlannerPreset[];
}

export type FootLabel = "L" | "R";

export interface PlannerPanelAnnotation {
  panel: PanelName;
  foot: FootLabel;
}

export interface PlannerAnnotation {
  eventIndex: number;
  beat: number;
  row: string;
  panels: PlannerPanelAnnotation[];
  actionType: string;
  stepCost: number;
  totalCost: number;
}

export interface PlannerJob {
  jobId: string;
  status: "queued" | "running" | "done" | "error";
  message: string;
  result?: {
    chart: Record<string, string>;
    settingsUsed: PlannerSettings;
    annotations: PlannerAnnotation[];
  } | null;
  error?: string | null;
}

export interface PlannerCorrection {
  eventIndex: number;
  beat: number;
  row: string;
  panel: PanelName;
  plannerFoot: FootLabel;
  correctedFoot: FootLabel;
}

export interface FootworkCorrectionExport {
  schemaVersion: 1;
  createdAt: string;
  source: {
    kind: "sm";
    packageName: string;
    fileName: string;
    zipEntry?: string;
    sha256: string;
    text: string;
  };
  chart: {
    singleChartIndex: number;
    stepType: string;
    description: string;
    difficulty: string;
    meter: string;
    title?: string;
    artist?: string;
  };
  planner: {
    settingsUsed: PlannerSettings;
    annotations: PlannerAnnotation[];
  };
  corrections: PlannerCorrection[];
}
