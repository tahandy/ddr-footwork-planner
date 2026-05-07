"""Linear feature cost model and named style profiles."""

from __future__ import annotations

from typing import Optional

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


class LinearCostModel:
    """Score feature dictionaries by ``sum(weight[name] * value)``."""

    def __init__(self, profile: str = "standard", overrides: Optional[dict[str, float]] = None):
        self.weights = dict(WEIGHT_PROFILES["standard"])
        if profile != "standard":
            self.weights.update(WEIGHT_PROFILES.get(profile, {}))
        if overrides:
            self.weights.update(overrides)

    def score(self, features: dict[str, float]) -> tuple[float, dict[str, float]]:
        """Return total cost and per-feature weighted contributions."""

        weighted = {k: self.weights.get(k, 0.0) * v for k, v in features.items()}
        return sum(weighted.values()), weighted
