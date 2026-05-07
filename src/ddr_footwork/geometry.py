"""Physical-ish stance and torso geometry features.

This module is deliberately simple but mathematically explicit.  A stance is
summarized from the geometric centers of the left and right foot contacts.
Future work can replace this with a richer hip/leg model without changing the
solver.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import cache
import math

from .encoding import mask_center, wrap_angle


@dataclass(frozen=True)
class StanceAnalysis:
    preferred_theta: float
    stance_width: float
    stance_depth: float
    crossing_amount: float
    hip_offset: float
    support_instability: float


@cache
def analyze_stance(lf: int, rf: int, theta: float) -> StanceAnalysis:
    """Analyze a two-foot stance.

    ``preferred_theta`` is a coarse torso-yaw proxy derived from the line from
    left foot to right foot.  Neutral home stance has preferred angle zero.
    """

    lx, ly = mask_center(lf)
    rx, ry = mask_center(rf)
    dx = rx - lx
    dy = ry - ly

    preferred_theta = wrap_angle(math.atan2(dy, dx))
    stance_width = abs(dx)
    stance_depth = abs(dy)
    crossing_amount = max(0.0, lx - rx)

    hip_x = 0.5 * (lx + rx)
    hip_y = 0.5 * (ly + ry)
    hip_offset = math.hypot(hip_x, hip_y)

    support_instability = 0.0
    if stance_width < 0.5:
        support_instability += 0.5 - stance_width
    support_instability += crossing_amount

    return StanceAnalysis(
        preferred_theta=preferred_theta,
        stance_width=stance_width,
        stance_depth=stance_depth,
        crossing_amount=crossing_amount,
        hip_offset=hip_offset,
        support_instability=support_instability,
    )


def candidate_next_thetas(prev_theta: float, target_theta: float, qtheta_func) -> list[int]:
    """Generate plausible next torso angles between current and target angle."""

    delta = wrap_angle(target_theta - prev_theta)
    candidates: list[int] = []
    for fraction in (0.0, 0.25, 0.50, 0.75, 1.0):
        theta_q = qtheta_func(prev_theta + fraction * delta)
        if theta_q not in candidates:
            candidates.append(theta_q)
    candidates.sort()
    return candidates
