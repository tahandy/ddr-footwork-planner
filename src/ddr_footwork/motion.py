"""Movement model: applies actions, evolves torso angle, and creates transitions."""

from __future__ import annotations

from typing import Iterable

from .actions import ActionModel
from .costs import LinearCostModel
from .encoding import FOOT_BOTH, FOOT_L, FOOT_R, deqtheta, qomega, qtheta, wrap_angle
from .geometry import analyze_stance, candidate_next_thetas
from .models import Action, Event, PhysicalScales, Pose, Transition, TransitionContext


def infer_last_foot(action: Action, pose: Pose) -> int:
    """Infer the last active foot after an action."""

    left_used = action.lf_hits != 0
    right_used = action.rf_hits != 0
    if left_used and right_used:
        return FOOT_BOTH
    if left_used:
        return FOOT_L
    if right_used:
        return FOOT_R
    return pose.last_foot


class MovementModel:
    """Generate weighted successor transitions from a pose and chart context."""

    def __init__(
        self,
        action_model: ActionModel | None = None,
        scales: PhysicalScales = PhysicalScales(),
    ):
        self.action_model = action_model or ActionModel()
        self.scales = scales

    def legal_successors(
        self,
        pose: Pose,
        context: TransitionContext,
        cost_model: LinearCostModel,
    ) -> Iterable[Transition]:
        """Yield all legal, scored transitions from ``pose`` for ``context``."""

        for action in self.action_model.legal_actions(pose, context.event):
            base = self._apply_action_without_theta(pose, context.event, action)
            if base is None:
                continue

            target_theta = analyze_stance(base.lf, base.rf, pose.theta).preferred_theta
            for theta_q in candidate_next_thetas(pose.theta, target_theta, qtheta):
                theta = deqtheta(theta_q)
                dt = max(context.dt_seconds, self.scales.min_dt)
                omega = wrap_angle(theta - pose.theta) / dt

                nxt = Pose(
                    lf=base.lf,
                    rf=base.rf,
                    theta_q=theta_q,
                    omega_q=qomega(omega),
                    hold_lf=base.hold_lf,
                    hold_rf=base.hold_rf,
                    last_foot=base.last_foot,
                )

                yield Transition(
                    prev=pose,
                    action=action,
                    next=nxt,
                    cost=cost_model.transition_cost(pose, action, nxt, context, self.scales),
                )

    def transition_features(
        self,
        prev: Pose,
        action: Action,
        nxt: Pose,
        context: TransitionContext,
    ) -> dict[str, float]:
        """Compute diagnostic features for a selected transition."""

        from .features import extract_features

        return extract_features(prev, action, nxt, context, self.scales)

    def _apply_action_without_theta(self, pose: Pose, event: Event, action: Action) -> Pose | None:
        """Apply panel contacts and holds, preserving torso state temporarily."""

        lf = pose.lf
        rf = pose.rf
        if action.lf_hits:
            lf = action.lf_hits
        if action.rf_hits:
            rf = action.rf_hits

        if pose.hold_lf and (pose.hold_lf & lf) != pose.hold_lf:
            return None
        if pose.hold_rf and (pose.hold_rf & rf) != pose.hold_rf:
            return None

        hold_lf = pose.hold_lf & ~event.hold_end_mask
        hold_rf = pose.hold_rf & ~event.hold_end_mask
        hold_lf |= event.hold_start_mask & action.lf_hits
        hold_rf |= event.hold_start_mask & action.rf_hits

        return Pose(
            lf=lf,
            rf=rf,
            theta_q=pose.theta_q,
            omega_q=pose.omega_q,
            hold_lf=hold_lf,
            hold_rf=hold_rf,
            last_foot=infer_last_foot(action, pose),
        )
