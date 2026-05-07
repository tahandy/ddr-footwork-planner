"""Core immutable domain objects for the DDR footwork planner."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from .encoding import FOOT_NONE, LEFT, RIGHT, deqomega, deqtheta, qomega, qtheta


class ActionType(Enum):
    """Semantic label for an action, used for diagnostics and features."""

    NONE = "none"
    TAP = "tap"
    JUMP = "jump"
    BRACKET = "bracket"
    FOOTSWITCH = "footswitch"
    JACK = "jack"
    HOLD_START = "hold_start"
    HOLD_RELEASE = "hold_release"


@dataclass(frozen=True)
class Event:
    """A chart row that has at least one relevant gameplay symbol."""

    beat: float
    row: str
    hit_mask: int
    hold_start_mask: int
    hold_end_mask: int
    mine_mask: int = 0


@dataclass(frozen=True)
class Pose:
    """Hidden player state after an event.

    ``lf`` and ``rf`` are panel-contact masks. ``theta_q`` is torso angle,
    quantized in radians. ``omega_q`` is torso angular velocity, quantized in
    radians/sec. Holds are represented by the panels each foot is committed to.
    """

    lf: int
    rf: int
    theta_q: int
    omega_q: int
    hold_lf: int
    hold_rf: int
    last_foot: int

    @property
    def theta(self) -> float:
        return deqtheta(self.theta_q)

    @property
    def omega(self) -> float:
        return deqomega(self.omega_q)


INITIAL_POSE = Pose(
    lf=LEFT,
    rf=RIGHT,
    theta_q=qtheta(0.0),
    omega_q=qomega(0.0),
    hold_lf=0,
    hold_rf=0,
    last_foot=FOOT_NONE,
)


@dataclass(frozen=True)
class Action:
    """A foot assignment for one chart event."""

    lf_hits: int
    rf_hits: int
    action_type: ActionType


@dataclass(frozen=True)
class TransitionContext:
    """Timing and chart context associated with a transition."""

    event: Event
    prev_event: Event | None
    dt_beats: float
    dt_seconds: float
    bpm: float
    warped: bool = False


@dataclass(frozen=True)
class PhysicalScales:
    """Comfortable human movement scales used to normalize dynamic features."""

    comfortable_foot_speed: float = 3.0
    comfortable_torso_omega: float = 4.0
    comfortable_torso_alpha: float = 20.0
    min_dt: float = 1e-3


@dataclass(frozen=True)
class Transition:
    """A weighted edge in the finite-state movement graph."""

    prev: Pose
    action: Action
    next: Pose
    features: tuple[tuple[str, float], ...]
    weighted_features: tuple[tuple[str, float], ...]
    cost: float


@dataclass
class PlanStep:
    """One selected transition in the final decoded path."""

    event: Event
    action: Action
    pose: Pose
    features: dict[str, float]
    weighted_features: dict[str, float]
    step_cost: float
    total_cost: float
