import { PANEL_BITS, PANELS, type NoteEvent, type SimChart, type Simfile, type TimedChart, type TimingLine, type TimingSegment } from "./types";
import { classifyNoteQuantization } from "./quantization";

export function parseSmText(text: string): Simfile {
  const tags: Record<string, string> = {};
  const tagRe = /#([^:;]+):([^;]*);/gis;
  for (const match of text.matchAll(tagRe)) {
    const tag = match[1].trim().toUpperCase();
    if (tag !== "NOTES") {
      tags[tag] = match[2].trim();
    }
  }

  const charts: SimChart[] = [];
  const notesRe = /#NOTES:(.*?);/gis;
  for (const match of text.matchAll(notesRe)) {
    const parts = match[1].trim().split(":", 6).map((part) => part.trim());
    if (parts.length === 6) {
      charts.push({
        stepType: parts[0],
        description: parts[1],
        difficulty: parts[2],
        meter: parts[3],
        radar: parts[4],
        noteData: parts[5],
      });
    }
  }

  return { tags, charts };
}

export function singleCharts(simfile: Simfile): SimChart[] {
  return simfile.charts.filter((chart) => chart.stepType.toLowerCase().includes("dance-single"));
}

export function chartLabel(chart: SimChart): string {
  return `${chart.difficulty} ${chart.meter}`;
}

export function parseTimingSegments(tag?: string): TimingSegment[] {
  if (!tag) {
    return [];
  }
  return tag
    .split(",")
    .map((part) => {
      const [beat, value] = part.trim().split("=", 2);
      return { beat: Number(beat), value: Number(value) };
    })
    .filter((segment) => Number.isFinite(segment.beat) && Number.isFinite(segment.value))
    .sort((a, b) => a.beat - b.beat);
}

export class TimingMap {
  readonly bpms: TimingSegment[];
  readonly stops: TimingSegment[];
  readonly delays: TimingSegment[];
  readonly warps: TimingSegment[];
  readonly offset: number;

  constructor(tags: Record<string, string>) {
    this.bpms = parseTimingSegments(tags.BPMS);
    if (this.bpms.length === 0) {
      this.bpms.push({ beat: 0, value: 120 });
    }
    this.bpms.sort((a, b) => a.beat - b.beat);
    if (this.bpms[0].beat > 0) {
      this.bpms.unshift({ beat: 0, value: this.bpms[0].value });
    }
    this.stops = parseTimingSegments(tags.STOPS);
    this.delays = parseTimingSegments(tags.DELAYS);
    this.warps = parseTimingSegments(tags.WARPS);
    this.offset = Number(tags.OFFSET || 0) || 0;
  }

  secondsAtBeat(beat: number): number {
    if (beat <= 0) {
      return -this.offset;
    }

    let total = 0;
    let cur = 0;

    for (let i = 0; i < this.bpms.length; i += 1) {
      const segment = this.bpms[i];
      const nextBeat = this.bpms[i + 1]?.beat ?? Number.POSITIVE_INFINITY;
      if (nextBeat <= 0) {
        continue;
      }
      if (segment.beat >= beat) {
        break;
      }
      const start = Math.max(cur, 0, segment.beat);
      const end = Math.min(beat, nextBeat);
      if (end > start) {
        total += ((end - start) * 60) / segment.value;
        cur = end;
      }
    }

    if (cur < beat) {
      total += ((beat - cur) * 60) / this.bpmAt(cur);
    }

    for (const stop of this.stops) {
      if (0 < stop.beat && stop.beat <= beat) {
        total += stop.value;
      }
    }
    for (const delay of this.delays) {
      if (0 < delay.beat && delay.beat <= beat) {
        total += delay.value;
      }
    }

    return total - this.offset;
  }

  bpmAt(beat: number): number {
    let bpm = this.bpms[0].value;
    for (const segment of this.bpms) {
      if (segment.beat > beat) {
        break;
      }
      bpm = segment.value;
    }
    return bpm;
  }
}

export function buildTimedChart(simfile: Simfile, chart: SimChart): TimedChart {
  const timing = new TimingMap(simfile.tags);
  const notes: NoteEvent[] = [];
  let eventIndex = 0;
  let maxBeat = 0;

  const measures = chart.noteData.split(",");
  for (let measureIndex = 0; measureIndex < measures.length; measureIndex += 1) {
    const rows = measures[measureIndex]
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("//"));
    if (!rows.length) {
      continue;
    }

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex].slice(0, 4).padEnd(4, "0");
      const beat = measureIndex * 4 + (rowIndex * 4) / rows.length;
      maxBeat = Math.max(maxBeat, beat);

      let mask = 0;
      let holdStartMask = 0;
      let holdEndMask = 0;
      let mineMask = 0;
      for (let col = 0; col < 4; col += 1) {
        const bit = PANEL_BITS[PANELS[col]];
        const ch = row[col]?.toUpperCase();
        if (ch === "1") {
          mask |= bit;
        } else if (ch === "2" || ch === "4") {
          mask |= bit;
          holdStartMask |= bit;
        } else if (ch === "3") {
          holdEndMask |= bit;
        } else if (ch === "M") {
          mineMask |= bit;
        }
      }

      if (mask || holdStartMask || holdEndMask || mineMask) {
        notes.push({
          eventIndex,
          beat,
          second: timing.secondsAtBeat(beat),
          row,
          mask,
          holdStartMask,
          holdEndMask,
          mineMask,
          measure: measureIndex,
          rowIndex,
          quantization: classifyNoteQuantization(beat),
        });
        eventIndex += 1;
      }
    }
  }

  const timingLines: TimingLine[] = [];
  const lineMaxBeat = Math.ceil(Math.max(maxBeat, ...notes.map((note) => note.beat)));
  for (let beat = 0; beat <= lineMaxBeat + 4; beat += 1) {
    timingLines.push({
      beat,
      second: timing.secondsAtBeat(beat),
      kind: beat % 4 === 0 ? "measure" : "beat",
      label: beat % 4 === 0 ? `${Math.floor(beat / 4) + 1}` : "",
    });
  }

  const durationSeconds = Math.max(
    timing.secondsAtBeat(lineMaxBeat + 4),
    ...notes.map((note) => note.second + 4),
    0,
  );

  return { chart, notes, timingLines, durationSeconds, maxBeat: lineMaxBeat };
}
