import "./styles.css";
import "./laneViewer";
import "./timelineBar";
import { buildCorrectionExport, correctionExportFileName } from "./corrections";
import { loadPackageFile } from "./packageLoader";
import { fetchPlannerJob, fetchPlannerPresets, startPlannerAnalysis } from "./plannerApi";
import { buildTimedChart, chartLabel, singleCharts } from "./simfile";
import type { ChartBundle, LoadedPackage, PlannerPreset, PlannerSettings, SimChart } from "./types";
import { DDRLaneViewer } from "./laneViewer";
import { DDRTimelineBar } from "./timelineBar";

const lane = required<DDRLaneViewer>("#lane");
const fileInput = required<HTMLInputElement>("#file-input");
const chartSelect = required<HTMLSelectElement>("#chart-select");
const playToggle = required<HTMLButtonElement>("#play-toggle");
const timeline = required<DDRTimelineBar>("#timeline");
const clock = required<HTMLElement>("#clock");
const songMeta = required<HTMLElement>("#song-meta");
const plannerPreset = required<HTMLSelectElement>("#planner-preset");
const analyzeButton = required<HTMLButtonElement>("#analyze-button");
const plannerStatus = required<HTMLElement>("#planner-status");
const plannerProfile = required<HTMLSelectElement>("#planner-profile");
const plannerBrackets = required<HTMLInputElement>("#planner-brackets");
const plannerBeam = required<HTMLInputElement>("#planner-beam");
const plannerMargin = required<HTMLInputElement>("#planner-margin");
const editLabelsToggle = required<HTMLButtonElement>("#edit-labels-toggle");
const correctionCount = required<HTMLElement>("#correction-count");
const exportCorrections = required<HTMLButtonElement>("#export-corrections");
const clearCorrections = required<HTMLButtonElement>("#clear-corrections");

let loaded: LoadedPackage | null = null;
let charts: SimChart[] = [];
let selectedIndex = 0;
let plannerPresets: PlannerPreset[] = [];
let pollToken = 0;
let lastPlannerSettingsUsed: PlannerSettings | null = null;

void initializePlannerControls();

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) {
    return;
  }
  try {
    loaded?.dispose();
    loaded = await loadPackageFile(file);
    charts = singleCharts(loaded.simfile);
    if (!charts.length) {
      throw new Error("No dance-single charts found.");
    }
    selectedIndex = 0;
    populateCharts();
    loadSelectedChart();
    analyzeButton.disabled = false;
  } catch (error) {
    songMeta.textContent = error instanceof Error ? error.message : "Unable to load file.";
    chartSelect.disabled = true;
    playToggle.disabled = true;
    analyzeButton.disabled = true;
  }
});

chartSelect.addEventListener("change", () => {
  selectedIndex = Number(chartSelect.value);
  loadSelectedChart();
});

plannerPreset.addEventListener("change", () => {
  const preset = plannerPresets.find((item) => item.id === plannerPreset.value);
  if (preset) {
    applyPlannerSettings(preset.settings);
  }
});

analyzeButton.addEventListener("click", () => {
  void analyzeSelectedChart();
});

editLabelsToggle.addEventListener("click", () => {
  lane.setCorrectionEditing(!lane.getCorrectionEditing());
});

clearCorrections.addEventListener("click", () => {
  lane.clearCorrections();
});

exportCorrections.addEventListener("click", () => {
  void exportCorrectionFile();
});

playToggle.addEventListener("click", () => {
  if (lane.isPlaying) {
    lane.pause();
  } else {
    lane.play();
  }
});

timeline.addEventListener("timelineseek", (event) => {
  lane.seek((event as CustomEvent<{ time: number }>).detail.time);
});

timeline.addEventListener("repeatchange", (event) => {
  const { start, end } = (event as CustomEvent<{ start: number; end: number }>).detail;
  lane.setRepeat(start, end);
});

lane.addEventListener("timechange", (event) => {
  const time = (event as CustomEvent<{ time: number }>).detail.time;
  timeline.setTime(time);
  clock.textContent = `${formatTime(time)} / ${formatTime(lane.totalDuration)}`;
});

lane.addEventListener("durationchange", (event) => {
  const duration = (event as CustomEvent<{ duration: number }>).detail.duration;
  timeline.setDuration(duration);
  clock.textContent = `0:00.00 / ${formatTime(duration)}`;
});

lane.addEventListener("playstatechange", (event) => {
  const playing = (event as CustomEvent<{ playing: boolean }>).detail.playing;
  playToggle.textContent = playing ? "Pause" : "Play";
});

lane.addEventListener("correctionchange", (event) => {
  const count = (event as CustomEvent<{ count: number }>).detail.count;
  updateCorrectionControls(count);
});

lane.addEventListener("correctioneditchange", (event) => {
  const enabled = (event as CustomEvent<{ enabled: boolean }>).detail.enabled;
  editLabelsToggle.setAttribute("aria-pressed", String(enabled));
  editLabelsToggle.textContent = enabled ? "Editing" : "Edit Labels";
});

function populateCharts() {
  chartSelect.replaceChildren();
  charts.forEach((chart, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = chartLabel(chart);
    chartSelect.append(option);
  });
  chartSelect.disabled = charts.length <= 1;
}

function loadSelectedChart() {
  if (!loaded) {
    return;
  }
  const chart = charts[selectedIndex];
  const bundle: ChartBundle = {
    simfile: loaded.simfile,
    chart,
    timedChart: buildTimedChart(loaded.simfile, chart),
    audioUrl: loaded.audioUrl,
    packageName: loaded.packageName,
  };
  lane.loadChart(bundle);
  lane.setPlannerAnnotations([]);
  lastPlannerSettingsUsed = null;
  updateCorrectionControls(0);
  playToggle.disabled = false;
  chartSelect.value = String(selectedIndex);
  const title = loaded.simfile.tags.TITLE || loaded.packageName;
  const artist = loaded.simfile.tags.ARTIST ? ` · ${loaded.simfile.tags.ARTIST}` : "";
  const audio = loaded.audioUrl ? "audio loaded" : "no audio";
  songMeta.textContent = `${title}${artist} · ${chartLabel(chart)} · ${audio}`;
  plannerStatus.textContent = "Planner idle";
}

async function initializePlannerControls() {
  try {
    const response = await fetchPlannerPresets();
    plannerPresets = response.presets;
    plannerPreset.replaceChildren();
    for (const preset of plannerPresets) {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      plannerPreset.append(option);
    }

    plannerProfile.replaceChildren();
    for (const profile of response.profiles) {
      const option = document.createElement("option");
      option.value = profile;
      option.textContent = profile;
      plannerProfile.append(option);
    }
    const standard = plannerPresets.find((preset) => preset.id === "standard") ?? plannerPresets[0];
    if (standard) {
      plannerPreset.value = standard.id;
      applyPlannerSettings(standard.settings);
    }
    plannerStatus.textContent = "Planner ready";
  } catch {
    plannerStatus.textContent = "Planner backend offline";
    plannerPreset.replaceChildren(new Option("Standard", "standard"));
    plannerProfile.replaceChildren(new Option("standard", "standard"));
    plannerPresets = [
      {
        id: "standard",
        label: "Standard",
        settings: { preset: "standard", profile: "standard", allowBrackets: true, beamSize: 5000, costMargin: 75 },
      },
    ];
    applyPlannerSettings(plannerPresets[0].settings);
  }
}

function applyPlannerSettings(settings: PlannerSettings) {
  plannerProfile.value = settings.profile;
  plannerBrackets.checked = settings.allowBrackets;
  plannerBeam.value = String(settings.beamSize);
  plannerMargin.value = String(settings.costMargin);
}

function readPlannerSettings(): PlannerSettings {
  return {
    preset: plannerPreset.value || "standard",
    profile: plannerProfile.value || "standard",
    allowBrackets: plannerBrackets.checked,
    beamSize: Number(plannerBeam.value) || 5000,
    costMargin: Number(plannerMargin.value) || 75,
  };
}

async function analyzeSelectedChart() {
  if (!loaded) {
    return;
  }
  const token = ++pollToken;
  analyzeButton.disabled = true;
  plannerStatus.textContent = "Submitting analysis";
  lane.setPlannerAnnotations([]);
  lastPlannerSettingsUsed = null;
  updateCorrectionControls(0);
  try {
    const jobId = await startPlannerAnalysis(loaded.smText, selectedIndex, readPlannerSettings());
    await pollPlannerJob(jobId, token);
  } catch (error) {
    plannerStatus.textContent = error instanceof Error ? error.message : "Analysis failed";
  } finally {
    analyzeButton.disabled = false;
  }
}

async function pollPlannerJob(jobId: string, token: number) {
  while (token === pollToken) {
    const job = await fetchPlannerJob(jobId);
    plannerStatus.textContent = job.message;
    if (job.status === "done") {
      const annotations = job.result?.annotations ?? [];
      lastPlannerSettingsUsed = job.result?.settingsUsed ?? readPlannerSettings();
      lane.setPlannerAnnotations(annotations);
      plannerStatus.textContent = `Analysis complete · ${annotations.length} rows`;
      updateCorrectionControls(0);
      return;
    }
    if (job.status === "error") {
      plannerStatus.textContent = job.error || job.message || "Analysis failed";
      return;
    }
    await delay(300);
  }
}

async function exportCorrectionFile() {
  if (!loaded || !lastPlannerSettingsUsed) {
    return;
  }
  const chart = charts[selectedIndex];
  const corrections = lane.getCorrections();
  const exportData = await buildCorrectionExport({
    loaded,
    chart,
    singleChartIndex: selectedIndex,
    settingsUsed: lastPlannerSettingsUsed,
    annotations: lane.getPlannerAnnotations(),
    corrections,
  });
  const blob = new Blob([`${JSON.stringify(exportData, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = correctionExportFileName(loaded.simfile, chart);
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function updateCorrectionControls(count: number) {
  const hasAnnotations = lane.getPlannerAnnotations().length > 0;
  correctionCount.textContent = `${count} ${count === 1 ? "edit" : "edits"}`;
  editLabelsToggle.disabled = !hasAnnotations;
  exportCorrections.disabled = !hasAnnotations;
  clearCorrections.disabled = count === 0;
  if (!hasAnnotations && lane.getCorrectionEditing()) {
    lane.setCorrectionEditing(false);
  }
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function formatTime(seconds: number) {
  const safe = Math.max(0, seconds || 0);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes}:${rest.toFixed(2).padStart(5, "0")}`;
}

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`App shell is missing ${selector}.`);
  }
  return element;
}
