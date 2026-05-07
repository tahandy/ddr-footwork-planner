"""Numeric transition-cost kernel with optional Numba acceleration."""

from __future__ import annotations

import math

try:  # pragma: no cover - exercised only when the optional extra is installed.
    from numba import njit
    from numba.extending import register_jitable
except ImportError:  # pragma: no cover - default dependency set has no numba.
    njit = None
    register_jitable = None

from .encoding import DOWN, FOOT_BOTH, FOOT_L, FOOT_R, LEFT, OMEGA_SCALE, RIGHT, THETA_SCALE, UP

ACTION_NONE = 0
ACTION_TAP = 1
ACTION_JUMP = 2
ACTION_BRACKET = 3
ACTION_FOOTSWITCH = 4
ACTION_JACK = 5
ACTION_HOLD_START = 6
ACTION_HOLD_RELEASE = 7

FEATURE_WEIGHT_NAMES = (
    "lf_move",
    "lf_speed_norm_sq",
    "rf_move",
    "rf_speed_norm_sq",
    "same_panel",
    "torso_rotation",
    "torso_rotation_sq",
    "twist_error",
    "twist_error_sq",
    "torso_omega_norm_sq",
    "torso_alpha_norm_sq",
    "stance_width_error",
    "stance_depth",
    "crossing_amount",
    "hip_offset",
    "support_instability",
    "facing_away",
    "hold_active",
    "warped_interval",
    "same_foot",
)

ACTION_WEIGHT_NAMES = (
    "",
    "action_tap",
    "action_jump",
    "action_bracket",
    "action_footswitch",
    "action_jack",
    "action_hold_start",
    "action_hold_release",
)


def _jitable(func):
    if register_jitable is None:
        return func
    return register_jitable(func)


@_jitable
def _wrap_angle(x: float) -> float:
    return (x + math.pi) % (2.0 * math.pi) - math.pi


@_jitable
def _deqtheta(q: int) -> float:
    return _wrap_angle(q / THETA_SCALE)


@_jitable
def _deqomega(q: int) -> float:
    return q / OMEGA_SCALE


@_jitable
def _popcount(mask: int) -> int:
    count = 0
    if mask & LEFT:
        count += 1
    if mask & DOWN:
        count += 1
    if mask & UP:
        count += 1
    if mask & RIGHT:
        count += 1
    return count


@_jitable
def _mask_center_x(mask: int) -> float:
    count = 0
    total = 0.0
    if mask & LEFT:
        count += 1
        total -= 1.0
    if mask & DOWN:
        count += 1
    if mask & UP:
        count += 1
    if mask & RIGHT:
        count += 1
        total += 1.0
    if count == 0:
        return 0.0
    return total / count


@_jitable
def _mask_center_y(mask: int) -> float:
    count = 0
    total = 0.0
    if mask & LEFT:
        count += 1
    if mask & DOWN:
        count += 1
        total -= 1.0
    if mask & UP:
        count += 1
        total += 1.0
    if mask & RIGHT:
        count += 1
    if count == 0:
        return 0.0
    return total / count


@_jitable
def _mask_distance(a: int, b: int) -> float:
    dx = _mask_center_x(a) - _mask_center_x(b)
    dy = _mask_center_y(a) - _mask_center_y(b)
    return math.hypot(dx, dy)


@_jitable
def _infer_last_foot(action_lf_hits: int, action_rf_hits: int, prev_last_foot: int) -> int:
    left_used = action_lf_hits != 0
    right_used = action_rf_hits != 0
    if left_used and right_used:
        return FOOT_BOTH
    if left_used:
        return FOOT_L
    if right_used:
        return FOOT_R
    return prev_last_foot


def _transition_cost_impl(
    prev_lf: int,
    prev_rf: int,
    prev_theta_q: int,
    prev_omega_q: int,
    prev_last_foot: int,
    action_lf_hits: int,
    action_rf_hits: int,
    action_type_code: int,
    nxt_lf: int,
    nxt_rf: int,
    nxt_theta_q: int,
    nxt_omega_q: int,
    nxt_hold_lf: int,
    nxt_hold_rf: int,
    dt_seconds: float,
    warped: bool,
    comfortable_foot_speed: float,
    comfortable_torso_omega: float,
    comfortable_torso_alpha: float,
    min_dt: float,
    feature_weights: tuple[float, ...],
    action_weights: tuple[float, ...],
) -> float:
    dt = max(dt_seconds, min_dt)
    total = 0.0

    if action_lf_hits:
        d = _mask_distance(prev_lf, action_lf_hits)
        total += feature_weights[0] * d
        total += feature_weights[1] * (d / dt / comfortable_foot_speed) ** 2

    if action_rf_hits:
        d = _mask_distance(prev_rf, action_rf_hits)
        total += feature_weights[2] * d
        total += feature_weights[3] * (d / dt / comfortable_foot_speed) ** 2

    if action_type_code != ACTION_NONE:
        total += action_weights[action_type_code]

    if nxt_lf & nxt_rf:
        total += feature_weights[4]

    lx = _mask_center_x(nxt_lf)
    ly = _mask_center_y(nxt_lf)
    rx = _mask_center_x(nxt_rf)
    ry = _mask_center_y(nxt_rf)
    dx = rx - lx
    dy = ry - ly

    preferred_theta = _wrap_angle(math.atan2(dy, dx))
    stance_width = abs(dx)
    stance_depth = abs(dy)
    crossing_amount = max(0.0, lx - rx)
    hip_offset = math.hypot(0.5 * (lx + rx), 0.5 * (ly + ry))

    support_instability = 0.0
    if stance_width < 0.5:
        support_instability += 0.5 - stance_width
    support_instability += crossing_amount

    prev_theta = _deqtheta(prev_theta_q)
    nxt_theta = _deqtheta(nxt_theta_q)
    prev_omega = _deqomega(prev_omega_q)
    nxt_omega = _deqomega(nxt_omega_q)

    twist = abs(_wrap_angle(preferred_theta - nxt_theta))
    rot = abs(_wrap_angle(nxt_theta - prev_theta))
    alpha = abs(nxt_omega - prev_omega) / dt

    total += feature_weights[5] * rot
    total += feature_weights[6] * rot * rot
    total += feature_weights[7] * twist
    total += feature_weights[8] * twist * twist
    total += feature_weights[9] * (abs(nxt_omega) / comfortable_torso_omega) ** 2
    total += feature_weights[10] * (alpha / comfortable_torso_alpha) ** 2
    total += feature_weights[11] * abs(stance_width - 2.0)
    total += feature_weights[12] * stance_depth
    total += feature_weights[13] * crossing_amount
    total += feature_weights[14] * hip_offset
    total += feature_weights[15] * support_instability
    total += feature_weights[16] * (abs(_wrap_angle(nxt_theta)) / math.pi)

    if nxt_hold_lf or nxt_hold_rf:
        total += feature_weights[17] * _popcount(nxt_hold_lf | nxt_hold_rf)

    if warped:
        total += feature_weights[18]

    new_last = _infer_last_foot(action_lf_hits, action_rf_hits, prev_last_foot)
    if new_last in (FOOT_L, FOOT_R) and prev_last_foot == new_last:
        total += feature_weights[19]

    return total


if njit is None:
    NUMBA_AVAILABLE = False
    _transition_cost_numba = None
else:  # pragma: no cover - depends on optional dependency.
    NUMBA_AVAILABLE = True
    _transition_cost_numba = njit(cache=True)(_transition_cost_impl)


def transition_cost_numeric(*args, use_numba: bool = True) -> float:
    """Return scalar transition cost, using Numba when available."""

    if use_numba and _transition_cost_numba is not None:
        return _transition_cost_numba(*args)
    return _transition_cost_impl(*args)
