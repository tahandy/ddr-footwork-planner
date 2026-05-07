"""StepMania timing support.

The planner needs physical time intervals, not only beat distances.  This module
integrates BPM segments exactly across arbitrary changes and adds StepMania stop
and delay durations.  Warps are exposed as interval flags so callers can choose
how strongly to penalize or special-case warped regions.

This is not a full StepMania renderer.  It provides the timing quantities needed
for foot-planning dynamics.
"""

from __future__ import annotations

from dataclasses import dataclass
import math


@dataclass(frozen=True)
class TimingSegment:
    """A StepMania timing segment represented as ``beat=value``."""

    beat: float
    value: float


class TimingMap:
    """Piecewise timing map for BPMs, stops, delays, offset, and warps."""

    def __init__(
        self,
        bpms: list[TimingSegment],
        offset: float = 0.0,
        stops: list[TimingSegment] | None = None,
        delays: list[TimingSegment] | None = None,
        warps: list[TimingSegment] | None = None,
    ):
        self.bpms = sorted(bpms or [TimingSegment(0.0, 120.0)], key=lambda s: s.beat)
        if self.bpms[0].beat > 0:
            self.bpms.insert(0, TimingSegment(0.0, self.bpms[0].value))

        self.offset = offset
        self.stops = sorted(stops or [], key=lambda s: s.beat)
        self.delays = sorted(delays or [], key=lambda s: s.beat)
        self.warps = sorted(warps or [], key=lambda s: s.beat)

    @staticmethod
    def parse_segments(tag: str | None) -> list[TimingSegment]:
        """Parse StepMania ``beat=value`` comma-separated timing tags."""

        if not tag:
            return []
        out: list[TimingSegment] = []
        for part in tag.split(","):
            if "=" not in part:
                continue
            a, b = part.strip().split("=", 1)
            try:
                out.append(TimingSegment(float(a), float(b)))
            except ValueError:
                continue
        return out

    @classmethod
    def from_sm_tags(cls, sm: dict) -> "TimingMap":
        """Build a timing map from top-level tags returned by ``parse_sm_file``."""

        return cls(
            bpms=cls.parse_segments(sm.get("BPMS")) or [TimingSegment(0.0, 120.0)],
            offset=float(sm.get("OFFSET", "0") or 0.0),
            stops=cls.parse_segments(sm.get("STOPS")),
            delays=cls.parse_segments(sm.get("DELAYS")),
            warps=cls.parse_segments(sm.get("WARPS")),
        )

    def bpm_at(self, beat: float) -> float:
        """Return the active BPM at ``beat``."""

        bpm = self.bpms[0].value
        for seg in self.bpms:
            if seg.beat > beat:
                break
            bpm = seg.value
        return bpm

    def is_warped(self, beat0: float, beat1: float) -> bool:
        """Return whether the interval crosses a warp segment start."""

        return any(beat0 <= w.beat < beat1 for w in self.warps)

    def seconds_between(self, beat0: float, beat1: float) -> float:
        """Integrate real seconds between two beats.

        BPM changes are integrated piecewise. Stops and delays inside the open
        interval add real elapsed time. Offset cancels out for intervals, so it
        is stored for absolute-time reporting but not used here.
        """

        if beat1 <= beat0:
            return 1e-3

        total = 0.0
        cur = beat0

        for i, seg in enumerate(self.bpms):
            next_beat = self.bpms[i + 1].beat if i + 1 < len(self.bpms) else math.inf
            if next_beat <= beat0:
                continue
            if seg.beat >= beat1:
                break

            start = max(cur, beat0, seg.beat)
            end = min(beat1, next_beat)
            if end > start:
                total += (end - start) * 60.0 / seg.value
                cur = end

        if cur < beat1:
            total += (beat1 - cur) * 60.0 / self.bpm_at(cur)

        for stop in self.stops:
            if beat0 < stop.beat <= beat1:
                total += stop.value

        for delay in self.delays:
            if beat0 < delay.beat <= beat1:
                total += delay.value

        return max(total, 1e-3)
