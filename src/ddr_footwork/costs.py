"""Linear feature cost model and named style profiles."""

from __future__ import annotations

from typing import Optional

from .fast_costs import (
    ACTION_BRACKET,
    ACTION_FOOTSWITCH,
    ACTION_HOLD_RELEASE,
    ACTION_HOLD_START,
    ACTION_JACK,
    ACTION_JUMP,
    ACTION_NONE,
    ACTION_TAP,
    ACTION_WEIGHT_NAMES,
    FEATURE_WEIGHT_NAMES,
    transition_cost_numeric,
)
from .models import Action, ActionType, PhysicalScales, Pose, TransitionContext

WEIGHT_PROFILES: dict[str, dict[str, float]] = {
    "standard": {
        "lf_move": 0.5,
        "rf_move": 0.5,
        "lf_speed_norm_sq": 1.0,
        "rf_speed_norm_sq": 1.0,
        "same_foot": 0.0,
        "action_jack": 4.0,
        "action_footswitch": 0.75,
        "action_jump": 0.2,
        "action_bracket": 1.5,
        "action_hold_start": 0.2,
        "same_panel": 100.0,
        "torso_rotation": 0.5,
        "torso_rotation_sq": 0.5,
        "torso_omega_norm_sq": 1.0,
        "torso_alpha_norm_sq": 0.5,
        "twist_error": 1.5,
        "twist_error_sq": 0.5,
        "facing_away": 2.0,
        "crossing_amount": 3.0,
        "support_instability": 1.5,
        "hip_offset": 0.25,
        "stance_depth": 0.25,
        "stance_width_error": 0.25,
        "hold_active": 0.05,
        "warped_interval": 1.0,
    },
    "beginner": {
        "action_jack": 2.0,
        "action_bracket": 20.0,
        "crossing_amount": 8.0,
        "twist_error_sq": 2.0,
        "facing_away": 5.0,
    },
    "technical": {
        "action_jack": 6.0,
        "action_bracket": 0.8,
        "crossing_amount": 1.5,
        "twist_error_sq": 1.0,
        "facing_away": 1.0,
    },
    "no_bracket": {"action_bracket": 100.0},
}

ACTION_TYPE_CODES = {
    ActionType.NONE: ACTION_NONE,
    ActionType.TAP: ACTION_TAP,
    ActionType.JUMP: ACTION_JUMP,
    ActionType.BRACKET: ACTION_BRACKET,
    ActionType.FOOTSWITCH: ACTION_FOOTSWITCH,
    ActionType.JACK: ACTION_JACK,
    ActionType.HOLD_START: ACTION_HOLD_START,
    ActionType.HOLD_RELEASE: ACTION_HOLD_RELEASE,
}


class LinearCostModel:
    """Score feature dictionaries by ``sum(weight[name] * value)``."""

    def __init__(
        self,
        profile: str = "standard",
        overrides: Optional[dict[str, float]] = None,
        use_numba: bool = True,
    ):
        self.weights = dict(WEIGHT_PROFILES["standard"])
        if profile != "standard":
            self.weights.update(WEIGHT_PROFILES.get(profile, {}))
        if overrides:
            self.weights.update(overrides)
        self.use_numba = use_numba
        self.feature_weights = tuple(self.weights.get(name, 0.0) for name in FEATURE_WEIGHT_NAMES)
        self.action_weights = tuple(self.weights.get(name, 0.0) for name in ACTION_WEIGHT_NAMES)

    def cost(self, features: dict[str, float]) -> float:
        """Return the total weighted cost for ``features``."""

        return sum(self.weights.get(k, 0.0) * v for k, v in features.items())

    def weighted_features(self, features: dict[str, float]) -> dict[str, float]:
        """Return per-feature weighted contributions for diagnostics."""

        return {k: self.weights.get(k, 0.0) * v for k, v in sorted(features.items())}

    def score(self, features: dict[str, float]) -> tuple[float, dict[str, float]]:
        """Return total cost and per-feature weighted contributions."""

        weighted = self.weighted_features(features)
        return sum(weighted.values()), weighted

    def transition_cost(
        self,
        prev: Pose,
        action: Action,
        nxt: Pose,
        context: TransitionContext,
        scales: PhysicalScales,
    ) -> float:
        """Return fast scalar cost for one transition."""

        return transition_cost_numeric(
            prev.lf,
            prev.rf,
            prev.theta_q,
            prev.omega_q,
            prev.last_foot,
            action.lf_hits,
            action.rf_hits,
            ACTION_TYPE_CODES[action.action_type],
            nxt.lf,
            nxt.rf,
            nxt.theta_q,
            nxt.omega_q,
            nxt.hold_lf,
            nxt.hold_rf,
            context.dt_seconds,
            context.warped,
            scales.comfortable_foot_speed,
            scales.comfortable_torso_omega,
            scales.comfortable_torso_alpha,
            scales.min_dt,
            self.feature_weights,
            self.action_weights,
            use_numba=self.use_numba,
        )
