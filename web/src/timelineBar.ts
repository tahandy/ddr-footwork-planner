import {
  clampRepeatRange,
  initialRepeatRange,
  secondsToRatio,
  xToSeconds,
  type RepeatRange,
  type TimelineDragTarget,
} from "./timelineMath";

export class DDRTimelineBar extends HTMLElement {
  private readonly root: ShadowRoot;
  private readonly track: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly playhead: HTMLElement;
  private readonly repeatSpan: HTMLElement;
  private readonly startHandle: HTMLElement;
  private readonly endHandle: HTMLElement;
  private duration = 0;
  private time = 0;
  private repeat: RepeatRange = initialRepeatRange(0);
  private dragTarget: TimelineDragTarget | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = template();
    this.track = this.required(".track");
    this.fill = this.required(".fill");
    this.playhead = this.required(".playhead");
    this.repeatSpan = this.required(".repeat-span");
    this.startHandle = this.required(".repeat-start");
    this.endHandle = this.required(".repeat-end");
    this.bind();
  }

  setDuration(duration: number) {
    this.duration = Math.max(0, duration);
    this.repeat = initialRepeatRange(this.duration);
    this.time = 0;
    this.render();
    this.dispatchRepeat();
  }

  setTime(time: number) {
    this.time = Math.max(0, Math.min(time, this.duration));
    this.render();
  }

  setRepeat(start: number, end: number) {
    this.repeat = {
      start: Math.max(0, Math.min(start, end, this.duration)),
      end: Math.max(0, Math.min(Math.max(start, end), this.duration)),
    };
    this.render();
    this.dispatchRepeat();
  }

  getRepeat() {
    return { ...this.repeat };
  }

  private bind() {
    this.track.addEventListener("pointerdown", (event) => {
      const target = event.target as HTMLElement;
      if (target.classList.contains("repeat-start")) {
        this.dragTarget = "repeatStart";
      } else if (target.classList.contains("repeat-end")) {
        this.dragTarget = "repeatEnd";
      } else {
        this.dragTarget = "playhead";
      }
      this.track.setPointerCapture(event.pointerId);
      this.handlePointer(event);
    });

    this.track.addEventListener("pointermove", (event) => {
      if (this.dragTarget) {
        this.handlePointer(event);
      }
    });

    this.track.addEventListener("pointerup", (event) => {
      this.track.releasePointerCapture(event.pointerId);
      this.dragTarget = null;
    });

    this.track.addEventListener("pointercancel", () => {
      this.dragTarget = null;
    });
  }

  private handlePointer(event: PointerEvent) {
    const rect = this.track.getBoundingClientRect();
    const seconds = xToSeconds(event.clientX - rect.left, this.duration, rect.width);
    if (this.dragTarget === "playhead") {
      this.time = seconds;
      this.dispatchEvent(new CustomEvent("timelineseek", { detail: { time: this.time } }));
    } else if (this.dragTarget) {
      this.repeat = clampRepeatRange(this.dragTarget, seconds, this.repeat, this.duration);
      this.dispatchRepeat();
    }
    this.render();
  }

  private render() {
    const playRatio = secondsToRatio(this.time, this.duration);
    const startRatio = secondsToRatio(this.repeat.start, this.duration);
    const endRatio = secondsToRatio(this.repeat.end, this.duration);
    this.fill.style.width = `${playRatio * 100}%`;
    this.playhead.style.left = `${playRatio * 100}%`;
    this.repeatSpan.style.left = `${startRatio * 100}%`;
    this.repeatSpan.style.width = `${Math.max(0, endRatio - startRatio) * 100}%`;
    this.startHandle.style.left = `${startRatio * 100}%`;
    this.endHandle.style.left = `${endRatio * 100}%`;
  }

  private dispatchRepeat() {
    this.dispatchEvent(new CustomEvent("repeatchange", { detail: { ...this.repeat } }));
  }

  private required<T extends HTMLElement>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) {
      throw new Error(`Missing timeline element ${selector}`);
    }
    return element;
  }
}

function template() {
  return `
    <style>
      :host {
        display: block;
        min-width: 0;
        height: 38px;
        padding: 0 8px;
      }
      .track {
        position: relative;
        height: 100%;
        cursor: pointer;
        touch-action: none;
      }
      .rail {
        position: absolute;
        left: 0;
        right: 0;
        top: 50%;
        height: 8px;
        transform: translateY(-50%);
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 999px;
        background: #111419;
        overflow: hidden;
      }
      .fill {
        position: absolute;
        inset: 0 auto 0 0;
        width: 0;
        background: linear-gradient(90deg, #57606d, #9ca8ba);
      }
      .repeat-span {
        position: absolute;
        top: 50%;
        height: 18px;
        transform: translateY(-50%);
        border-radius: 4px;
        background: rgba(216,176,80,0.22);
        border: 1px solid rgba(216,176,80,0.42);
        pointer-events: none;
      }
      .handle {
        position: absolute;
        top: 50%;
        width: 14px;
        height: 28px;
        transform: translate(-50%, -50%);
        border: 1px solid rgba(255,255,255,0.36);
        border-radius: 4px;
        background: #d8b050;
        box-shadow: 0 5px 18px rgba(0,0,0,0.35);
      }
      .playhead {
        position: absolute;
        top: 50%;
        width: 3px;
        height: 32px;
        transform: translate(-50%, -50%);
        border-radius: 999px;
        background: #edf1f7;
        box-shadow: 0 0 0 2px rgba(0,0,0,0.45), 0 0 16px rgba(237,241,247,0.45);
        pointer-events: none;
      }
    </style>
    <div class="track">
      <div class="rail"><div class="fill"></div></div>
      <div class="repeat-span"></div>
      <div class="handle repeat-start" title="Repeat start"></div>
      <div class="handle repeat-end" title="Repeat end"></div>
      <div class="playhead"></div>
    </div>
  `;
}

customElements.define("ddr-timeline-bar", DDRTimelineBar);
