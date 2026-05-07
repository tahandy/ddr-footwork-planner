"""Minimal StepMania ``.sm`` parser for DDR singles foot-planning.

The parser intentionally extracts only what the planner needs:

- top-level timing tags such as ``BPMS``, ``STOPS``, ``DELAYS`` and ``WARPS``;
- ``#NOTES`` blocks;
- chart rows converted to panel bitmasks.

The code favors readability and robustness over complete simfile spec coverage.
Future work should add `.ssc` support and more exact comment/escape handling.
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional
import re

from .encoding import PANEL_BITS, PANELS
from .models import Event


def parse_sm_file(path: str | Path) -> dict:
    """Parse a StepMania `.sm` file into top-level tags and note blocks."""

    text = Path(path).read_text(encoding="utf-8", errors="ignore")
    return parse_sm_text(text)


def parse_sm_text(text: str) -> dict:
    """Parse StepMania `.sm` text into top-level tags and note blocks."""

    tags: dict[str, str | list[dict[str, str]]] = {}
    for match in re.finditer(r"#([^:;]+):([^;]*);", text, flags=re.S):
        tag = match.group(1).strip().upper()
        val = match.group(2).strip()
        if tag != "NOTES":
            tags[tag] = val

    notes_blocks: list[dict[str, str]] = []
    for match in re.finditer(r"#NOTES:(.*?);", text, flags=re.S):
        block = match.group(1).strip()
        parts = [p.strip() for p in block.split(":", 5)]
        if len(parts) == 6:
            notes_blocks.append(
                {
                    "step_type": parts[0],
                    "description": parts[1],
                    "difficulty": parts[2],
                    "meter": parts[3],
                    "radar": parts[4],
                    "note_data": parts[5],
                }
            )

    tags["NOTES_BLOCKS"] = notes_blocks
    return tags


def choose_chart(sm: dict, difficulty: Optional[str] = None, index: int = 0) -> dict:
    """Select a dance-single chart block by difficulty or index."""

    charts = [b for b in sm["NOTES_BLOCKS"] if "dance-single" in b["step_type"].lower()]
    if not charts:
        raise ValueError("No dance-single chart found")

    if difficulty:
        matches = [c for c in charts if c["difficulty"].lower() == difficulty.lower()]
        if not matches:
            raise ValueError(f"No dance-single chart with difficulty {difficulty!r}")
        return matches[0]

    return charts[index]


def parse_notes_block(notes_block: dict) -> list[Event]:
    """Convert a StepMania notes block into planner events.

    Supported symbols:

    - ``0``: empty
    - ``1``: tap
    - ``2``: hold start
    - ``3``: hold end
    - ``4``: roll start, treated like hold start
    - ``M``: mine, currently carried as metadata
    """

    measures = notes_block["note_data"].split(",")
    events: list[Event] = []

    for measure_idx, measure in enumerate(measures):
        rows: list[str] = []
        for line in measure.splitlines():
            line = line.strip()
            if not line or line.startswith("//"):
                continue
            rows.append(line)

        if not rows:
            continue

        for row_idx, row in enumerate(rows):
            row = row[:4]
            beat = measure_idx * 4.0 + row_idx * 4.0 / len(rows)

            hit = 0
            hold_start = 0
            hold_end = 0
            mine = 0

            for col, ch in enumerate(row):
                bit = PANEL_BITS[PANELS[col]]
                if ch == "1":
                    hit |= bit
                elif ch in ("2", "4"):
                    hit |= bit
                    hold_start |= bit
                elif ch == "3":
                    hold_end |= bit
                elif ch.upper() == "M":
                    mine |= bit

            if hit or hold_start or hold_end or mine:
                events.append(Event(beat, row, hit, hold_start, hold_end, mine))

    return events
