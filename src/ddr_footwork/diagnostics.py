"""Human-readable diagnostics and CSV export for decoded plans."""

from __future__ import annotations

from pathlib import Path
import csv
import math

from .encoding import mask_to_panels
from .models import Action, PlanStep, Pose


def action_string(action: Action) -> str:
    """Format an action as panel=foot labels."""

    parts: list[str] = []
    for panel in mask_to_panels(action.lf_hits):
        parts.append(f"{panel}=LF")
    for panel in mask_to_panels(action.rf_hits):
        parts.append(f"{panel}=RF")
    return ", ".join(parts) if parts else "(release/none)"


def pose_string(pose: Pose) -> str:
    """Format a pose for CLI output."""

    return (
        f"LF={mask_to_panels(pose.lf)} "
        f"RF={mask_to_panels(pose.rf)} "
        f"theta={math.degrees(pose.theta):6.1f}° "
        f"omega={pose.omega:6.2f}rad/s"
    )


def top_weighted_features(weighted: dict[str, float], n: int = 5) -> str:
    """Return the largest cost contributors for explanation/debugging."""

    items = sorted(weighted.items(), key=lambda kv: abs(kv[1]), reverse=True)
    items = [(k, v) for k, v in items if abs(v) > 1e-9][:n]
    return " ".join(f"{k}={v:.2f}" for k, v in items)


def export_plan_csv(plan: list[PlanStep], path: str | Path) -> None:
    """Write a plan with all features to CSV for tuning and analysis."""

    feature_names = sorted({k for step in plan for k in step.features})
    with Path(path).open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "beat",
                "row",
                "action_type",
                "action",
                "lf_pos",
                "rf_pos",
                "theta_deg",
                "omega",
                "step_cost",
                "total_cost",
                "top_weighted_features",
                *feature_names,
            ]
        )
        for step in plan:
            writer.writerow(
                [
                    step.event.beat,
                    step.event.row,
                    step.action.action_type.value,
                    action_string(step.action),
                    "+".join(mask_to_panels(step.pose.lf)),
                    "+".join(mask_to_panels(step.pose.rf)),
                    math.degrees(step.pose.theta),
                    step.pose.omega,
                    step.step_cost,
                    step.total_cost,
                    top_weighted_features(step.weighted_features),
                    *[step.features.get(k, 0.0) for k in feature_names],
                ]
            )
