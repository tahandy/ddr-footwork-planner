"""Inspect browser-exported foot label corrections against planner output."""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any, Literal

from .actions import ActionModel
from .costs import LinearCostModel
from .diagnostics import top_weighted_features
from .encoding import PANEL_BITS
from .motion import MovementModel
from .models import Action, PlanStep
from .simfile import parse_notes_block, parse_sm_text
from .solver import SolverConfig, solve_chart
from .timing import TimingMap

Foot = Literal["L", "R"]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Compare exported UI foot-label corrections.")
    parser.add_argument("corrections_json", help="Correction export JSON from the web UI.")
    parser.add_argument(
        "--sm",
        default=None,
        help="Optional .sm file override. By default the bundled source text is used.",
    )
    return parser


def main(argv: list[str] | None = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    correction_path = Path(args.corrections_json)
    if not correction_path.exists():
        parser.error(f"correction export not found: {correction_path}")
    data = json.loads(correction_path.read_text(encoding="utf-8"))
    sm_override = Path(args.sm).read_text(encoding="utf-8") if args.sm else None
    print(compare_correction_export(data, sm_override=sm_override))


def compare_correction_file(path: str | Path, sm_override: str | None = None) -> str:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    return compare_correction_export(data, sm_override=sm_override)


def compare_correction_export(data: dict[str, Any], sm_override: str | None = None) -> str:
    """Return a compact text report for a correction export."""

    source = data.get("source", {})
    sm_text = sm_override if sm_override is not None else source.get("text")
    if not isinstance(sm_text, str) or not sm_text.strip():
        raise ValueError("Correction export does not include bundled .sm text; provide --sm.")

    hash_warning = ""
    expected_hash = source.get("sha256")
    actual_hash = hashlib.sha256(sm_text.encode("utf-8")).hexdigest()
    if expected_hash and actual_hash != expected_hash:
        hash_warning = f"WARNING: source hash mismatch export={expected_hash} actual={actual_hash}"

    chart_index = int(data.get("chart", {}).get("singleChartIndex", 0))
    settings = data.get("planner", {}).get("settingsUsed", {})
    plan = _run_plan(sm_text, chart_index, settings if isinstance(settings, dict) else {})
    corrections = [item for item in data.get("corrections", []) if isinstance(item, dict)]
    by_panel: Counter[str] = Counter()
    by_action: Counter[str] = Counter()
    stale = 0
    details: list[str] = []

    for correction in corrections:
        event_index = int(correction.get("eventIndex", -1))
        panel = str(correction.get("panel", ""))
        if event_index < 0 or event_index >= len(plan):
            details.append(f"event {event_index}: skipped, outside rerun plan")
            continue
        step = plan[event_index]
        planner_foot = foot_for_panel(step.action, panel)
        exported_planner_foot = correction.get("plannerFoot")
        corrected_foot = correction.get("correctedFoot")
        if planner_foot != exported_planner_foot:
            stale += 1
        by_panel[panel] += 1
        by_action[step.action.action_type.value] += 1
        details.append(
            "event={event:4d} beat={beat:8.3f} row={row} panel={panel:5s} "
            "planner={planner} corrected={corrected} action={action:12s} cost={cost:8.3f} {features}".format(
                event=event_index,
                beat=step.event.beat,
                row=step.event.row,
                panel=panel,
                planner=planner_foot or "?",
                corrected=corrected_foot or "?",
                action=step.action.action_type.value,
                cost=step.step_cost,
                features=top_weighted_features(step.weighted_features),
            )
        )

    title = data.get("chart", {}).get("title") or source.get("fileName") or "(unknown)"
    chart_desc = _chart_description(data)
    lines = [
        f"Correction report: {title} / {chart_desc}",
        f"Corrections: {len(corrections)} / planner events: {len(plan)}",
    ]
    if hash_warning:
        lines.append(hash_warning)
    if stale:
        lines.append(f"WARNING: {stale} correction(s) no longer match the rerun planner baseline.")
    lines.extend(
        [
            f"By panel: {_format_counter(by_panel)}",
            f"By action: {_format_counter(by_action)}",
            "",
            "Changed labels:",
            *details,
        ]
    )
    return "\n".join(lines)


def foot_for_panel(action: Action, panel: str) -> Foot | None:
    bit = PANEL_BITS.get(panel)
    if bit is None:
        return None
    if action.lf_hits & bit:
        return "L"
    if action.rf_hits & bit:
        return "R"
    return None


def _run_plan(sm_text: str, single_chart_index: int, settings: dict[str, Any]) -> list[PlanStep]:
    sm = parse_sm_text(sm_text)
    charts = [chart for chart in sm["NOTES_BLOCKS"] if "dance-single" in chart["step_type"].lower()]
    if single_chart_index >= len(charts):
        raise ValueError(f"No dance-single chart at index {single_chart_index}")

    profile = str(settings.get("profile") or "standard")
    allow_brackets = bool(settings.get("allowBrackets", settings.get("allow_brackets", True)))
    beam_size = int(settings.get("beamSize", settings.get("beam_size", 5000)))
    cost_margin = float(settings.get("costMargin", settings.get("cost_margin", 75.0)))

    chart = charts[single_chart_index]
    return solve_chart(
        parse_notes_block(chart),
        TimingMap.from_sm_tags(sm),
        MovementModel(action_model=ActionModel(allow_brackets=allow_brackets)),
        LinearCostModel(profile=profile),
        config=SolverConfig(beam_size=beam_size, cost_margin=cost_margin),
    )


def _chart_description(data: dict[str, Any]) -> str:
    chart = data.get("chart", {})
    difficulty = chart.get("difficulty", "?")
    meter = chart.get("meter", "?")
    return f"{difficulty} {meter}"


def _format_counter(counter: Counter[str]) -> str:
    if not counter:
        return "(none)"
    return ", ".join(f"{key}={count}" for key, count in sorted(counter.items()))


if __name__ == "__main__":
    main()
