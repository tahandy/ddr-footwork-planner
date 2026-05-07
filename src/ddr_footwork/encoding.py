"""Low-level encodings for DDR panels, feet, and torso motion.

The planner uses compact integer encodings for speed and hashability.  A foot
contact is represented by a bit mask over the four DDR panels.  For example,
``LEFT | DOWN`` means a foot is bracketing Left+Down.

Torso angle and angular velocity are quantized so they can be part of a finite
DP state.  The model is still conceptually continuous; quantization is simply a
tractable approximation.
"""

from __future__ import annotations

from functools import cache
import math

PANELS = ["Left", "Down", "Up", "Right"]

LEFT = 1 << 0
DOWN = 1 << 1
UP = 1 << 2
RIGHT = 1 << 3

PANEL_BITS = {"Left": LEFT, "Down": DOWN, "Up": UP, "Right": RIGHT}
PANEL_POS = {"Left": (-1.0, 0.0), "Down": (0.0, -1.0), "Up": (0.0, 1.0), "Right": (1.0, 0.0)}

FOOT_NONE = -1
FOOT_L = 0
FOOT_R = 1
FOOT_BOTH = 2

THETA_SCALE = 16
OMEGA_SCALE = 8


def wrap_angle(x: float) -> float:
    """Wrap an angle in radians to ``[-pi, pi)``."""

    return (x + math.pi) % (2 * math.pi) - math.pi


def qtheta(theta: float) -> int:
    """Quantize torso angle in radians."""

    return round(wrap_angle(theta) * THETA_SCALE)


def deqtheta(q: int) -> float:
    """Dequantize torso angle to radians."""

    return wrap_angle(q / THETA_SCALE)


def qomega(omega: float) -> int:
    """Quantize torso angular velocity in radians/sec."""

    return round(omega * OMEGA_SCALE)


def deqomega(q: int) -> float:
    """Dequantize torso angular velocity in radians/sec."""

    return q / OMEGA_SCALE


@cache
def mask_to_panels(mask: int) -> tuple[str, ...]:
    """Convert a panel bitmask to ordered panel names."""

    return tuple(p for p in PANELS if mask & PANEL_BITS[p])


def popcount(mask: int) -> int:
    """Return number of contacted panels in a bitmask."""

    return mask.bit_count()


@cache
def mask_center(mask: int) -> tuple[float, float]:
    """Return geometric center of a foot-contact mask in panel coordinates."""

    panels = mask_to_panels(mask)
    if not panels:
        return 0.0, 0.0
    xs = [PANEL_POS[p][0] for p in panels]
    ys = [PANEL_POS[p][1] for p in panels]
    return sum(xs) / len(xs), sum(ys) / len(ys)


@cache
def mask_distance(a: int, b: int) -> float:
    """Euclidean distance between two foot-contact centers."""

    ax, ay = mask_center(a)
    bx, by = mask_center(b)
    return math.hypot(ax - bx, ay - by)
