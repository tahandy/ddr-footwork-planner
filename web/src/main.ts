import "./styles.css";
import "./laneViewer";
import "./timelineBar";
import { loadPackageFile } from "./packageLoader";
import { buildTimedChart, chartLabel, singleCharts } from "./simfile";
import type { ChartBundle, LoadedPackage, SimChart } from "./types";
import { DDRLaneViewer } from "./laneViewer";
import { DDRTimelineBar } from "./timelineBar";

const lane = required<DDRLaneViewer>("#lane");
const fileInput = required<HTMLInputElement>("#file-input");
const chartSelect = required<HTMLSelectElement>("#chart-select");
const playToggle = required<HTMLButtonElement>("#play-toggle");
const timeline = required<DDRTimelineBar>("#timeline");
const clock = required<HTMLElement>("#clock");
const songMeta = required<HTMLElement>("#song-meta");

let loaded: LoadedPackage | null = null;
let charts: SimChart[] = [];
let selectedIndex = 0;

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
  } catch (error) {
    songMeta.textContent = error instanceof Error ? error.message : "Unable to load file.";
    chartSelect.disabled = true;
    playToggle.disabled = true;
  }
});

chartSelect.addEventListener("change", () => {
  selectedIndex = Number(chartSelect.value);
  loadSelectedChart();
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
  playToggle.disabled = false;
  chartSelect.value = String(selectedIndex);
  const title = loaded.simfile.tags.TITLE || loaded.packageName;
  const artist = loaded.simfile.tags.ARTIST ? ` · ${loaded.simfile.tags.ARTIST}` : "";
  const audio = loaded.audioUrl ? "audio loaded" : "no audio";
  songMeta.textContent = `${title}${artist} · ${chartLabel(chart)} · ${audio}`;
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
