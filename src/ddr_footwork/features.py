"""Transition feature extraction.

Features are the bridge between the physical model and the optimizer.  The
solver only sees scalar costs, but diagnostics preserve all feature values and
weighted contributions so model behavior can be inspected.
"""

from __future__ import annotations

import math

from .encoding import mask_distance, popcount, wrap_angle
from .geometry import analyze_stance
from .models import Action, ActionType, PhysicalScales, Pose, TransitionContext
from .motion import infer_last_foot


def extract_features(
    prev: Pose,
    action: Action,
    nxt: Pose,
    context: TransitionContext,
    scales: PhysicalScales,
) -> dict[str, float]:
    """Compute an interpretable feature vector for one transition."""

    dt = max(context.dt_seconds, scales.min_dt)
    f: dict[str, float] = {}

    if action.lf_hits:
        d = mask_distance(prev.lf, action.lf_hits)
        f["lf_move"] = d
        f["lf_speed_norm_sq"] = (d / dt / scales.comfortable_foot_speed) ** 2

    if action.rf_hits:
        d = mask_distance(prev.rf, action.rf_hits)
        f["rf_move"] = d
        f["rf_speed_norm_sq"] = (d / dt / scales.comfortable_foot_speed) ** 2

    if action.action_type != ActionType.NONE:
        f[f"action_{action.action_type.value}"] = 1.0

    if nxt.lf & nxt.rf:
        f["same_panel"] = 1.0

    stance = analyze_stance(nxt.lf, nxt.rf, nxt.theta)
    twist = abs(wrap_angle(stance.preferred_theta - nxt.theta))
    rot = abs(wrap_angle(nxt.theta - prev.theta))
    alpha = abs(nxt.omega - prev.omega) / dt

    f["torso_rotation"] = rot
    f["torso_rotation_sq"] = rot * rot
    f["twist_error"] = twist
    f["twist_error_sq"] = twist * twist
    f["torso_omega_norm_sq"] = (abs(nxt.omega) / scales.comfortable_torso_omega) ** 2
    f["torso_alpha_norm_sq"] = (alpha / scales.comfortable_torso_alpha) ** 2

    f["stance_width_error"] = abs(stance.stance_width - 2.0)
    f["stance_depth"] = stance.stance_depth
    f["crossing_amount"] = stance.crossing_amount
    f["hip_offset"] = stance.hip_offset
    f["support_instability"] = stance.support_instability
    f["facing_away"] = abs(wrap_angle(nxt.theta)) / math.pi

    if nxt.hold_lf or nxt.hold_rf:
        f["hold_active"] = popcount(nxt.hold_lf | nxt.hold_rf)

    if context.warped:
        f["warped_interval"] = 1.0

    # Explicit same-foot marker separate from action_jack for future profiles.
    new_last = infer_last_foot(action, prev)
    if new_last in (0, 1) and prev.last_foot == new_last:
        f["same_foot"] = 1.0

    return f
