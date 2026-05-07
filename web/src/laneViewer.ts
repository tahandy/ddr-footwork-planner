import { buildTimedChart } from "./simfile";
import {
  PANEL_BITS,
  PANELS,
  type ChartBundle,
  type FootLabel,
  type NoteEvent,
  type NoteQuantization,
  type PlannerAnnotation,
  type PlannerCorrection,
  type PanelName,
  type SimChart,
  type Simfile,
} from "./types";

type Skin = "classic" | "flat" | "minimal";
type ColorMode = "quantization" | "panel" | "monochrome";
type NoteSoundType = "clap" | "drum" | "click";

interface PlayfieldRect {
  x: number;
  width: number;
  subLaneWidth: number;
}

interface NoteHitRect {
  eventIndex: number;
  panel: PanelName;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LaneConfig {
  audioEnabled: boolean;
  noteSeparation: number;
  speed: number;
  skin: Skin;
  subLaneWidth: number;
  arrowScale: number;
  colorMode: ColorMode;
  repeatEnabled: boolean;
  repeatStart: number | null;
  repeatEnd: number | null;
  repeatDelayMs: number;
  noteSoundsEnabled: boolean;
  noteSoundType: NoteSoundType;
  noteSoundVolume: number;
  receptorFlashEnabled: boolean;
  receptorFlashMs: number;
}

const DEFAULT_CONFIG: LaneConfig = {
  audioEnabled: true,
  noteSeparation: 300,
  speed: 1,
  skin: "classic",
  subLaneWidth: 76,
  arrowScale: 1,
  colorMode: "quantization",
  repeatEnabled: false,
  repeatStart: null,
  repeatEnd: null,
  repeatDelayMs: 650,
  noteSoundsEnabled: false,
  noteSoundType: "clap",
  noteSoundVolume: 0.38,
  receptorFlashEnabled: true,
  receptorFlashMs: 140,
};

export class DDRLaneViewer extends HTMLElement {
  private readonly root: ShadowRoot;
  private readonly canvas: HTMLCanvasElement;
  private readonly settings: HTMLElement;
  private readonly audio = new Audio();
  private ctx: CanvasRenderingContext2D;
  private bundle: ChartBundle | null = null;
  private config: LaneConfig = { ...DEFAULT_CONFIG };
  private playing = false;
  private currentTime = 0;
  private duration = 0;
  private rafId = 0;
  private clockStartMs = 0;
  private clockStartTime = 0;
  private pendingLoop = false;
  private wasPlayingBeforeSettings = false;
  private lastFeedbackTime = 0;
  private triggeredRows = new Set<string>();
  private soundedRows = new Set<string>();
  private flashUntil = [0, 0, 0, 0];
  private audioContext: AudioContext | null = null;
  private plannerAnnotations = new Map<number, PlannerAnnotation>();
  private plannerCorrections = new Map<string, PlannerCorrection>();
  private noteHitRects: NoteHitRect[] = [];
  private correctionEditing = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = template();
    this.canvas = this.required<HTMLCanvasElement>("canvas");
    this.settings = this.required<HTMLElement>(".settings-overlay");
    const ctx = this.canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable.");
    }
    this.ctx = ctx;

    this.audio.preload = "auto";
    this.audio.addEventListener("ended", () => this.pause());
    this.bindControls();
  }

  connectedCallback() {
    const resize = () => {
      this.resizeCanvas();
      this.draw();
    };
    new ResizeObserver(resize).observe(this);
    resize();
    this.rafId = requestAnimationFrame(this.frame);
  }

  disconnectedCallback() {
    cancelAnimationFrame(this.rafId);
    this.pause();
  }

  loadChart(bundle: ChartBundle) {
    this.pause();
    this.bundle = bundle;
    this.duration = bundle.timedChart.durationSeconds;
    this.currentTime = 0;
    this.audio.src = bundle.audioUrl ?? "";
    this.audio.currentTime = 0;
    this.audio.playbackRate = this.config.speed;
    this.triggeredRows.clear();
    this.soundedRows.clear();
    this.plannerAnnotations.clear();
    this.clearCorrections(false);
    this.lastFeedbackTime = 0;
    this.dispatchDuration();
    this.dispatchTime();
    this.draw();
  }

  loadSimChart(simfile: Simfile, chart: SimChart, audioUrl?: string, packageName?: string) {
    this.loadChart({
      simfile,
      chart,
      timedChart: buildTimedChart(simfile, chart),
      audioUrl,
      packageName,
    });
  }

  play() {
    if (!this.bundle || this.playing) {
      return;
    }
    this.playing = true;
    this.pendingLoop = false;
    this.clockStartMs = performance.now();
    this.clockStartTime = this.currentTime;
    this.lastFeedbackTime = this.currentTime;
    this.audio.playbackRate = this.config.speed;
    if (this.hasAudio()) {
      this.audio.currentTime = Math.max(0, this.currentTime);
      void this.audio.play();
    }
    this.dispatchPlayState();
  }

  pause() {
    if (!this.playing && this.audio.paused) {
      return;
    }
    this.playing = false;
    this.audio.pause();
    this.dispatchPlayState();
  }

  seek(seconds: number) {
    this.currentTime = clamp(seconds, 0, this.duration || 0);
    this.clockStartMs = performance.now();
    this.clockStartTime = this.currentTime;
    this.lastFeedbackTime = this.currentTime;
    this.triggeredRows.clear();
    this.soundedRows.clear();
    if (this.hasAudio()) {
      this.audio.currentTime = this.currentTime;
    }
    this.pendingLoop = false;
    this.dispatchTime();
    this.draw();
  }

  setRepeat(startSeconds: number, endSeconds: number, delayMs: number = this.config.repeatDelayMs) {
    this.config.repeatStart = Math.max(0, Math.min(startSeconds, endSeconds));
    this.config.repeatEnd = Math.max(startSeconds, endSeconds);
    this.config.repeatDelayMs = Math.max(0, delayMs);
    this.syncSettings();
    this.dispatchRepeat();
  }

  clearRepeat() {
    this.config.repeatStart = null;
    this.config.repeatEnd = null;
    this.pendingLoop = false;
    this.syncSettings();
    this.dispatchRepeat();
  }

  get isPlaying() {
    return this.playing;
  }

  get time() {
    return this.currentTime;
  }

  get totalDuration() {
    return this.duration;
  }

  setPlannerAnnotations(annotations: PlannerAnnotation[]) {
    this.plannerAnnotations = new Map(annotations.map((annotation) => [annotation.eventIndex, annotation]));
    this.clearCorrections(false);
    this.dispatchCorrectionChange();
    this.draw();
  }

  getPlannerAnnotations() {
    return [...this.plannerAnnotations.values()].sort((a, b) => a.eventIndex - b.eventIndex);
  }

  getCorrections() {
    return [...this.plannerCorrections.values()].sort((a, b) => {
      if (a.eventIndex !== b.eventIndex) {
        return a.eventIndex - b.eventIndex;
      }
      return a.panel.localeCompare(b.panel);
    });
  }

  setCorrections(corrections: PlannerCorrection[]) {
    this.plannerCorrections.clear();
    for (const correction of corrections) {
      if (this.plannerFoot(correction.eventIndex, correction.panel) === correction.plannerFoot) {
        this.plannerCorrections.set(this.correctionKey(correction.eventIndex, correction.panel), correction);
      }
    }
    this.dispatchCorrectionChange();
    this.draw();
  }

  clearCorrections(dispatch = true) {
    this.plannerCorrections.clear();
    if (dispatch) {
      this.dispatchCorrectionChange();
      this.draw();
    }
  }

  setCorrectionEditing(enabled: boolean) {
    this.correctionEditing = enabled;
    if (enabled) {
      this.pause();
    }
    this.dispatchEvent(new CustomEvent("correctioneditchange", { detail: { enabled } }));
    this.draw();
  }

  getCorrectionEditing() {
    return this.correctionEditing;
  }

  private frame = (now: number) => {
    if (this.playing) {
      if (this.hasAudio()) {
        this.currentTime = this.audio.currentTime;
      } else {
        this.currentTime = this.clockStartTime + ((now - this.clockStartMs) / 1000) * this.config.speed;
      }
      this.processHitFeedback(this.lastFeedbackTime, this.currentTime, now);
      this.lastFeedbackTime = this.currentTime;
      this.handleRepeat();
      if (this.currentTime >= this.duration && this.duration > 0) {
        this.seek(this.duration);
        this.pause();
      }
      this.dispatchTime();
    }
    this.draw();
    this.rafId = requestAnimationFrame(this.frame);
  };

  private handleRepeat() {
    if (
      !this.config.repeatEnabled ||
      this.pendingLoop ||
      this.config.repeatStart === null ||
      this.config.repeatEnd === null
    ) {
      return;
    }
    if (this.currentTime < this.config.repeatEnd) {
      return;
    }
    this.pendingLoop = true;
    const shouldContinue = this.playing;
    this.playing = false;
    this.audio.pause();
    window.setTimeout(() => {
      this.seek(this.config.repeatStart ?? 0);
      this.triggeredRows.clear();
      this.soundedRows.clear();
      this.pendingLoop = false;
      if (shouldContinue) {
        this.play();
      }
    }, this.config.repeatDelayMs);
  }

  private processHitFeedback(prevTime: number, nextTime: number, nowMs: number) {
    const chart = this.bundle?.timedChart;
    if (!chart || nextTime < prevTime) {
      return;
    }
    const soundHorizon = nextTime + 0.055 * this.config.speed;
    for (const note of chart.notes) {
      const key = `${note.beat}:${note.row}`;

      if (this.config.noteSoundsEnabled && note.second > prevTime && note.second <= soundHorizon) {
        if (!this.soundedRows.has(key)) {
          this.soundedRows.add(key);
          const secondsUntilNote = Math.max(0, (note.second - nextTime) / Math.max(this.config.speed, 0.001));
          this.playNoteSoundAt((this.audioContext?.currentTime ?? 0) + secondsUntilNote);
        }
      }

      if (note.second <= prevTime || note.second > nextTime || this.triggeredRows.has(key)) {
        continue;
      }
      this.triggeredRows.add(key);
      if (this.config.receptorFlashEnabled) {
        for (let i = 0; i < 4; i += 1) {
          const bit = PANEL_BITS[PANELS[i]];
          if (note.mask & bit || note.holdEndMask & bit || note.mineMask & bit) {
            this.flashUntil[i] = nowMs + this.config.receptorFlashMs;
          }
        }
      }
    }
  }

  private async ensureAudioContext() {
    const AudioCtor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      return null;
    }
    this.audioContext ??= new AudioCtor();
    if (this.audioContext.state === "suspended") {
      await this.audioContext.resume();
    }
    return this.audioContext;
  }

  private playNoteSoundAt(startTime: number) {
    const ctx = this.audioContext;
    if (!ctx) {
      return;
    }
    const t = Math.max(ctx.currentTime, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.config.noteSoundVolume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    gain.connect(ctx.destination);

    if (this.config.noteSoundType === "clap") {
      const noise = ctx.createBufferSource();
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      }
      noise.buffer = buffer;
      noise.connect(gain);
      noise.start(t);
      noise.stop(t + 0.05);
      return;
    }

    const osc = ctx.createOscillator();
    osc.type = this.config.noteSoundType === "drum" ? "sine" : "square";
    osc.frequency.setValueAtTime(this.config.noteSoundType === "drum" ? 145 : 880, t);
    if (this.config.noteSoundType === "drum") {
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.06);
    }
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  private hasAudio() {
    return Boolean(this.config.audioEnabled && this.bundle?.audioUrl);
  }

  private draw() {
    const { width, height } = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = width / dpr;
    const h = height / dpr;
    this.ctx.save();
    this.ctx.scale(dpr, dpr);
    this.ctx.clearRect(0, 0, w, h);
    const playfield = this.playfield(w);
    this.drawBackground(w, h, playfield);
    this.drawTimingLines(h, playfield);
    this.drawReceptors(playfield, performance.now());
    this.drawNotes(h, playfield);
    this.ctx.restore();
  }

  private drawBackground(w: number, h: number, playfield: PlayfieldRect) {
    const g = this.ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#17191d");
    g.addColorStop(1, "#0d0f12");
    this.ctx.fillStyle = g;
    this.ctx.fillRect(0, 0, w, h);
    this.ctx.fillStyle = "rgba(0,0,0,0.24)";
    this.ctx.fillRect(playfield.x - 18, 0, playfield.width + 36, h);
    const colW = playfield.subLaneWidth;
    for (let i = 0; i < 4; i += 1) {
      this.ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.045)";
      this.ctx.fillRect(playfield.x + i * colW, 0, colW, h);
      this.ctx.strokeStyle = "rgba(255,255,255,0.10)";
      this.ctx.beginPath();
      this.ctx.moveTo(playfield.x + i * colW, 0);
      this.ctx.lineTo(playfield.x + i * colW, h);
      this.ctx.stroke();
    }
    this.ctx.strokeStyle = "rgba(255,255,255,0.16)";
    this.ctx.strokeRect(playfield.x, 0, playfield.width, h);
  }

  private drawTimingLines(h: number, playfield: PlayfieldRect) {
    const chart = this.bundle?.timedChart;
    if (!chart) {
      return;
    }
    const receptorY = this.receptorY();
    for (const line of chart.timingLines) {
      const y = receptorY + (line.second - this.currentTime) * this.config.noteSeparation;
      if (y < -30 || y > h + 30) {
        continue;
      }
      this.ctx.strokeStyle = line.kind === "measure" ? "rgba(232,236,241,0.30)" : "rgba(232,236,241,0.11)";
      this.ctx.lineWidth = line.kind === "measure" ? 1.5 : 1;
      this.ctx.beginPath();
      this.ctx.moveTo(playfield.x, y);
      this.ctx.lineTo(playfield.x + playfield.width, y);
      this.ctx.stroke();
      if (line.label) {
        this.ctx.fillStyle = "rgba(232,236,241,0.48)";
        this.ctx.font = "11px Inter, system-ui, sans-serif";
        this.ctx.fillText(line.label, Math.max(8, playfield.x - 26), y - 4);
      }
    }
  }

  private drawReceptors(playfield: PlayfieldRect, nowMs: number) {
    const y = this.receptorY();
    this.ctx.fillStyle = "rgba(220,225,232,0.08)";
    this.ctx.fillRect(playfield.x, y - 40, playfield.width, 80);
    for (let i = 0; i < 4; i += 1) {
      const flashAmount = clamp((this.flashUntil[i] - nowMs) / this.config.receptorFlashMs, 0, 1);
      if (flashAmount > 0) {
        this.ctx.fillStyle = `rgba(255,255,255,${0.25 * flashAmount})`;
        this.ctx.fillRect(playfield.x + i * playfield.subLaneWidth, y - 40, playfield.subLaneWidth, 80);
      }
      this.drawArrow(
        playfield.x + i * playfield.subLaneWidth + playfield.subLaneWidth / 2,
        y,
        this.arrowSize(playfield),
        PANELS[i],
        true,
      );
    }
  }

  private drawNotes(h: number, playfield: PlayfieldRect) {
    const chart = this.bundle?.timedChart;
    this.noteHitRects = [];
    if (!chart) {
      this.ctx.fillStyle = "rgba(232,236,241,0.62)";
      this.ctx.font = "16px Inter, system-ui, sans-serif";
      this.ctx.textAlign = "center";
      this.ctx.fillText("Open a .sm file or .zip package", playfield.x + playfield.width / 2, h / 2);
      this.ctx.textAlign = "start";
      return;
    }
    const receptorY = this.receptorY();
    for (const note of chart.notes) {
      const y = receptorY + (note.second - this.currentTime) * this.config.noteSeparation;
      if (y < -50 || y > h + 60) {
        continue;
      }
      for (let i = 0; i < 4; i += 1) {
        const bit = PANEL_BITS[PANELS[i]];
        if (note.mask & bit || note.holdEndMask & bit || note.mineMask & bit) {
          this.drawArrow(
            playfield.x + i * playfield.subLaneWidth + playfield.subLaneWidth / 2,
            y,
            this.arrowSize(playfield),
            PANELS[i],
            false,
            this.noteColor(note, i),
          );
          this.drawPlannerLabel(note, i, playfield.x + i * playfield.subLaneWidth + playfield.subLaneWidth / 2, y);
          this.noteHitRects.push({
            eventIndex: note.eventIndex,
            panel: PANELS[i],
            x: playfield.x + i * playfield.subLaneWidth,
            y: y - playfield.subLaneWidth * 0.56,
            width: playfield.subLaneWidth,
            height: playfield.subLaneWidth * 1.12,
          });
        }
      }
    }
  }

  private drawPlannerLabel(note: NoteEvent, panelIndex: number, x: number, y: number) {
    const panel = PANELS[panelIndex];
    const correction = this.plannerCorrections.get(this.correctionKey(note.eventIndex, panel));
    const label = correction?.correctedFoot ?? this.plannerFoot(note.eventIndex, panel);
    if (!label) {
      return;
    }
    const radius = Math.max(12, this.config.subLaneWidth * 0.18);
    this.ctx.save();
    this.ctx.fillStyle = label === "L" ? "rgba(78, 158, 255, 0.92)" : "rgba(255, 91, 113, 0.92)";
    this.ctx.strokeStyle = correction ? "rgba(255, 216, 92, 0.98)" : "rgba(12, 14, 18, 0.9)";
    this.ctx.lineWidth = correction ? 3 : 2;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.stroke();
    if (correction) {
      this.ctx.fillStyle = "rgba(255, 216, 92, 0.98)";
      this.ctx.beginPath();
      this.ctx.arc(x + radius * 0.66, y - radius * 0.66, Math.max(3, radius * 0.23), 0, Math.PI * 2);
      this.ctx.fill();
    }
    this.ctx.fillStyle = "#ffffff";
    this.ctx.font = `700 ${Math.round(radius * 1.15)}px Inter, system-ui, sans-serif`;
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "middle";
    this.ctx.fillText(label, x, y + 0.5);
    this.ctx.restore();
  }

  private plannerFoot(eventIndex: number, panel: PanelName): FootLabel | undefined {
    return this.plannerAnnotations.get(eventIndex)?.panels.find((entry) => entry.panel === panel)?.foot;
  }

  private correctionKey(eventIndex: number, panel: PanelName) {
    return `${eventIndex}:${panel}`;
  }

  private playfield(canvasWidth: number): PlayfieldRect {
    const width = this.config.subLaneWidth * 4;
    return {
      x: Math.round((canvasWidth - width) / 2),
      width,
      subLaneWidth: this.config.subLaneWidth,
    };
  }

  private arrowSize(playfield: PlayfieldRect) {
    return playfield.subLaneWidth * 0.49 * this.config.arrowScale;
  }

  private noteColor(note: NoteEvent, panelIndex: number) {
    const bit = PANEL_BITS[PANELS[panelIndex]];
    if (note.mineMask & bit) {
      return "#c64f5d";
    }
    if (this.config.colorMode === "panel") {
      return ["#d95668", "#5ba5f2", "#72c875", "#d8b050"][panelIndex];
    }
    if (this.config.colorMode === "monochrome") {
      return "#d7dde7";
    }
    const colors: Record<NoteQuantization, string> = {
      "4th": "#df4d5f",
      "8th": "#4f97e8",
      "12th": "#9c72e8",
      "16th": "#e5bf46",
      "24th": "#55c7b0",
      "32nd": "#65d07b",
      other: "#c9d1dc",
    };
    return colors[note.quantization];
  }

  private drawArrow(x: number, y: number, size: number, panel: string, receptor: boolean, colorOverride?: string) {
    const skinColors: Record<Skin, string[]> = {
      classic: ["#d95668", "#5ba5f2", "#72c875", "#d8b050"],
      flat: ["#e8edf5", "#bac3cf", "#bac3cf", "#e8edf5"],
      minimal: ["#aeb7c4", "#aeb7c4", "#aeb7c4", "#aeb7c4"],
    };
    const panelIndex = PANELS.indexOf(panel as never);
    const color = colorOverride ?? skinColors[this.config.skin][panelIndex];
    const rotations: Record<string, number> = { Left: -Math.PI / 2, Down: Math.PI, Up: 0, Right: Math.PI / 2 };

    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.rotate(rotations[panel] ?? 0);
    this.ctx.globalAlpha = receptor ? 0.45 : 0.96;
    this.ctx.fillStyle = receptor ? "rgba(255,255,255,0.08)" : color;
    this.ctx.strokeStyle = receptor ? "rgba(255,255,255,0.40)" : "rgba(255,255,255,0.58)";
    this.ctx.lineWidth = receptor ? 2 : 1.5;
    this.ctx.beginPath();
    this.ctx.moveTo(0, -size);
    this.ctx.lineTo(size * 0.82, size * 0.2);
    this.ctx.lineTo(size * 0.32, size * 0.2);
    this.ctx.lineTo(size * 0.32, size);
    this.ctx.lineTo(-size * 0.32, size);
    this.ctx.lineTo(-size * 0.32, size * 0.2);
    this.ctx.lineTo(-size * 0.82, size * 0.2);
    this.ctx.closePath();
    this.ctx.fill();
    this.ctx.stroke();
    this.ctx.restore();
  }

  private receptorY() {
    return 86;
  }

  private resizeCanvas() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }

  private bindControls() {
    this.required<HTMLButtonElement>(".settings-button").addEventListener("click", () => this.openSettings());
    this.required<HTMLButtonElement>(".close-settings").addEventListener("click", () => this.closeSettings(true));
    this.required<HTMLButtonElement>(".set-repeat-start").addEventListener("click", () => {
      this.setRepeat(this.currentTime, this.config.repeatEnd ?? this.duration);
    });
    this.required<HTMLButtonElement>(".set-repeat-end").addEventListener("click", () => {
      this.setRepeat(this.config.repeatStart ?? 0, this.currentTime);
    });
    this.required<HTMLButtonElement>(".clear-repeat").addEventListener("click", () => this.clearRepeat());
    this.required<HTMLInputElement>(".audio-enabled").addEventListener("change", (event) => {
      this.config.audioEnabled = (event.currentTarget as HTMLInputElement).checked;
      if (!this.config.audioEnabled) {
        this.audio.pause();
      }
    });
    this.required<HTMLInputElement>(".note-separation").addEventListener("input", (event) => {
      this.config.noteSeparation = Number((event.currentTarget as HTMLInputElement).value);
      this.draw();
    });
    this.required<HTMLInputElement>(".sublane-width").addEventListener("input", (event) => {
      this.config.subLaneWidth = Number((event.currentTarget as HTMLInputElement).value);
      this.draw();
    });
    this.required<HTMLInputElement>(".arrow-scale").addEventListener("input", (event) => {
      this.config.arrowScale = Number((event.currentTarget as HTMLInputElement).value);
      this.draw();
    });
    this.required<HTMLSelectElement>(".color-mode").addEventListener("change", (event) => {
      this.config.colorMode = (event.currentTarget as HTMLSelectElement).value as ColorMode;
      this.draw();
    });
    this.required<HTMLSelectElement>(".speed").addEventListener("change", (event) => {
      this.config.speed = Number((event.currentTarget as HTMLSelectElement).value);
      this.audio.playbackRate = this.config.speed;
      this.clockStartMs = performance.now();
      this.clockStartTime = this.currentTime;
    });
    this.required<HTMLSelectElement>(".skin").addEventListener("change", (event) => {
      this.config.skin = (event.currentTarget as HTMLSelectElement).value as Skin;
      this.draw();
    });
    this.required<HTMLInputElement>(".repeat-delay").addEventListener("change", (event) => {
      this.config.repeatDelayMs = Number((event.currentTarget as HTMLInputElement).value);
    });
    this.required<HTMLInputElement>(".repeat-enabled").addEventListener("change", (event) => {
      this.config.repeatEnabled = (event.currentTarget as HTMLInputElement).checked;
      this.dispatchRepeat();
    });
    this.required<HTMLInputElement>(".note-sounds-enabled").addEventListener("change", (event) => {
      this.config.noteSoundsEnabled = (event.currentTarget as HTMLInputElement).checked;
      if (this.config.noteSoundsEnabled) {
        void this.ensureAudioContext();
      }
    });
    this.required<HTMLSelectElement>(".note-sound-type").addEventListener("change", (event) => {
      this.config.noteSoundType = (event.currentTarget as HTMLSelectElement).value as NoteSoundType;
    });
    this.required<HTMLInputElement>(".note-sound-volume").addEventListener("input", (event) => {
      this.config.noteSoundVolume = Number((event.currentTarget as HTMLInputElement).value);
    });
    this.required<HTMLButtonElement>(".test-note-sound").addEventListener("click", () => {
      this.config.noteSoundsEnabled = true;
      this.required<HTMLInputElement>(".note-sounds-enabled").checked = true;
      void this.ensureAudioContext().then((ctx) => {
        if (ctx) {
          this.playNoteSoundAt(ctx.currentTime);
        }
      });
    });
    this.required<HTMLInputElement>(".receptor-flash-enabled").addEventListener("change", (event) => {
      this.config.receptorFlashEnabled = (event.currentTarget as HTMLInputElement).checked;
    });
    this.required<HTMLInputElement>(".receptor-flash-ms").addEventListener("change", (event) => {
      this.config.receptorFlashMs = Number((event.currentTarget as HTMLInputElement).value);
    });
    this.canvas.addEventListener("wheel", (event) => {
      if (this.playing) {
        return;
      }
      event.preventDefault();
      this.seek(this.currentTime + event.deltaY * 0.01);
    }, { passive: false });
    this.canvas.addEventListener("pointerdown", (event) => this.handleCorrectionPointerDown(event));
  }

  private handleCorrectionPointerDown(event: PointerEvent) {
    if (!this.correctionEditing) {
      return;
    }
    const hit = this.hitTest(event);
    if (!hit) {
      return;
    }
    event.preventDefault();
    this.pause();

    const plannerFoot = this.plannerFoot(hit.eventIndex, hit.panel);
    if (!plannerFoot) {
      return;
    }
    const key = this.correctionKey(hit.eventIndex, hit.panel);
    if (event.shiftKey) {
      this.plannerCorrections.delete(key);
      this.dispatchCorrectionChange();
      this.draw();
      return;
    }

    const current = this.plannerCorrections.get(key)?.correctedFoot ?? plannerFoot;
    const correctedFoot: FootLabel = current === "L" ? "R" : "L";
    if (correctedFoot === plannerFoot) {
      this.plannerCorrections.delete(key);
    } else {
      const note = this.bundle?.timedChart.notes.find((candidate) => candidate.eventIndex === hit.eventIndex);
      this.plannerCorrections.set(key, {
        eventIndex: hit.eventIndex,
        beat: note?.beat ?? this.plannerAnnotations.get(hit.eventIndex)?.beat ?? 0,
        row: note?.row ?? this.plannerAnnotations.get(hit.eventIndex)?.row ?? "",
        panel: hit.panel,
        plannerFoot,
        correctedFoot,
      });
    }
    this.dispatchCorrectionChange();
    this.draw();
  }

  private hitTest(event: PointerEvent): NoteHitRect | undefined {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    for (let i = this.noteHitRects.length - 1; i >= 0; i -= 1) {
      const candidate = this.noteHitRects[i];
      if (
        x >= candidate.x &&
        x <= candidate.x + candidate.width &&
        y >= candidate.y &&
        y <= candidate.y + candidate.height
      ) {
        return candidate;
      }
    }
    return undefined;
  }

  private openSettings() {
    this.wasPlayingBeforeSettings = this.playing;
    this.pause();
    this.syncSettings();
    this.settings.removeAttribute("hidden");
  }

  private closeSettings(resumeIfNeeded: boolean) {
    this.settings.setAttribute("hidden", "");
    if (resumeIfNeeded && this.wasPlayingBeforeSettings) {
      this.play();
    }
  }

  private syncSettings() {
    this.required<HTMLInputElement>(".audio-enabled").checked = this.config.audioEnabled;
    this.required<HTMLInputElement>(".note-separation").value = String(this.config.noteSeparation);
    this.required<HTMLInputElement>(".sublane-width").value = String(this.config.subLaneWidth);
    this.required<HTMLInputElement>(".arrow-scale").value = String(this.config.arrowScale);
    this.required<HTMLSelectElement>(".color-mode").value = this.config.colorMode;
    this.required<HTMLSelectElement>(".speed").value = String(this.config.speed);
    this.required<HTMLSelectElement>(".skin").value = this.config.skin;
    this.required<HTMLInputElement>(".repeat-delay").value = String(this.config.repeatDelayMs);
    this.required<HTMLInputElement>(".repeat-enabled").checked = this.config.repeatEnabled;
    this.required<HTMLInputElement>(".repeat-start").value = this.config.repeatStart?.toFixed(2) ?? "";
    this.required<HTMLInputElement>(".repeat-end").value = this.config.repeatEnd?.toFixed(2) ?? "";
    this.required<HTMLInputElement>(".note-sounds-enabled").checked = this.config.noteSoundsEnabled;
    this.required<HTMLSelectElement>(".note-sound-type").value = this.config.noteSoundType;
    this.required<HTMLInputElement>(".note-sound-volume").value = String(this.config.noteSoundVolume);
    this.required<HTMLInputElement>(".receptor-flash-enabled").checked = this.config.receptorFlashEnabled;
    this.required<HTMLInputElement>(".receptor-flash-ms").value = String(this.config.receptorFlashMs);
  }

  private dispatchTime() {
    this.dispatchEvent(new CustomEvent("timechange", { detail: { time: this.currentTime } }));
  }

  private dispatchDuration() {
    this.dispatchEvent(new CustomEvent("durationchange", { detail: { duration: this.duration } }));
  }

  private dispatchPlayState() {
    this.dispatchEvent(new CustomEvent("playstatechange", { detail: { playing: this.playing } }));
  }

  private dispatchRepeat() {
    this.dispatchEvent(
      new CustomEvent("repeatchange", {
        detail: {
          start: this.config.repeatStart,
          end: this.config.repeatEnd,
          enabled: this.config.repeatEnabled,
        },
      }),
    );
  }

  private dispatchCorrectionChange() {
    const corrections = this.getCorrections();
    this.dispatchEvent(
      new CustomEvent("correctionchange", {
        detail: {
          count: corrections.length,
          corrections,
        },
      }),
    );
  }

  private required<T extends Element>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) {
      throw new Error(`Missing element ${selector}`);
    }
    return element;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function template() {
  return `
    <style>
      :host {
        display: block;
        position: relative;
        min-height: 620px;
        border: 1px solid rgba(255,255,255,0.10);
        background: #101216;
        overflow: hidden;
      }
      canvas {
        display: block;
        width: 100%;
        height: min(72vh, 760px);
        min-height: 620px;
      }
      .settings-button {
        position: absolute;
        right: 14px;
        top: 14px;
        width: 38px;
        height: 38px;
        border: 1px solid rgba(255,255,255,0.18);
        background: rgba(15,17,20,0.82);
        color: #e8edf5;
        border-radius: 6px;
        cursor: pointer;
        font-size: 19px;
      }
      .settings-overlay {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        background: rgba(6,7,9,0.62);
        backdrop-filter: blur(6px);
      }
      .settings-overlay[hidden] {
        display: none;
      }
      .settings-panel {
        width: min(520px, calc(100% - 32px));
        max-height: calc(100% - 32px);
        overflow-y: auto;
        background: #191c21;
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 8px;
        box-shadow: 0 24px 80px rgba(0,0,0,0.45);
        padding: 18px;
        color: #edf1f7;
        font: 14px Inter, system-ui, sans-serif;
      }
      .settings-header {
        position: sticky;
        top: -18px;
        z-index: 1;
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 14px;
        padding: 0 0 10px;
        background: #191c21;
      }
      h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 650;
      }
      label {
        display: grid;
        gap: 6px;
        margin: 12px 0;
        color: #b8c0cc;
      }
      input, select, button {
        color: #edf1f7;
        background: #101216;
        border: 1px solid rgba(255,255,255,0.16);
        border-radius: 6px;
        min-height: 34px;
        padding: 0 10px;
      }
      .inline {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }
      .buttons {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      button {
        cursor: pointer;
      }
    </style>
    <canvas></canvas>
    <button class="settings-button" type="button" title="Playback settings">⚙</button>
    <section class="settings-overlay" hidden>
      <div class="settings-panel">
        <div class="settings-header">
          <h2>Playback Settings</h2>
          <button class="close-settings" type="button">Done</button>
        </div>
        <label><span><input class="audio-enabled" type="checkbox" checked /> Audio enabled</span></label>
        <div class="inline">
          <label>Speed
            <select class="speed">
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="1" selected>1.0x</option>
            </select>
          </label>
          <label>Note skin
            <select class="skin">
              <option value="classic">Classic</option>
              <option value="flat">Flat</option>
              <option value="minimal">Minimal</option>
            </select>
          </label>
        </div>
        <label>Color mode
          <select class="color-mode">
            <option value="quantization" selected>Quantization</option>
            <option value="panel">Panel</option>
            <option value="monochrome">Monochrome</option>
          </select>
        </label>
        <div class="inline">
          <label>Sublane width
            <input class="sublane-width" type="range" min="56" max="104" step="2" value="76" />
          </label>
          <label>Arrow size
            <input class="arrow-scale" type="range" min="0.75" max="1.18" step="0.01" value="1" />
          </label>
        </div>
        <label>Note separation
          <input class="note-separation" type="range" min="160" max="520" step="10" value="300" />
        </label>
        <label><span><input class="repeat-enabled" type="checkbox" /> Loop repeat section</span></label>
        <div class="inline">
          <label>Repeat start
            <input class="repeat-start" type="text" readonly placeholder="unset" />
          </label>
          <label>Repeat end
            <input class="repeat-end" type="text" readonly placeholder="unset" />
          </label>
        </div>
        <label>Loop delay ms
          <input class="repeat-delay" type="number" min="0" max="5000" step="50" value="650" />
        </label>
        <div class="buttons">
          <button class="set-repeat-start" type="button">Set Start</button>
          <button class="set-repeat-end" type="button">Set End</button>
          <button class="clear-repeat" type="button">Clear Loop</button>
        </div>
        <label><span><input class="note-sounds-enabled" type="checkbox" /> Note sounds</span></label>
        <div class="inline">
          <label>Sound
            <select class="note-sound-type">
              <option value="clap" selected>Clap</option>
              <option value="drum">Drum</option>
              <option value="click">Click</option>
            </select>
          </label>
          <label>Volume
            <input class="note-sound-volume" type="range" min="0" max="0.9" step="0.01" value="0.38" />
          </label>
        </div>
        <div class="buttons">
          <button class="test-note-sound" type="button">Test Sound</button>
        </div>
        <label><span><input class="receptor-flash-enabled" type="checkbox" checked /> Receptor flash</span></label>
        <label>Flash duration ms
          <input class="receptor-flash-ms" type="number" min="40" max="600" step="10" value="140" />
        </label>
      </div>
    </section>
  `;
}

customElements.define("ddr-lane-viewer", DDRLaneViewer);
