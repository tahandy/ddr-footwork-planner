"""Beam-pruned Viterbi / shortest-path solver."""

from __future__ import annotations

from dataclasses import dataclass

from .costs import LinearCostModel
from .encoding import LEFT, RIGHT, wrap_angle
from .models import Event, INITIAL_POSE, PlanStep, Pose, Transition, TransitionContext
from .motion import MovementModel
from .timing import TimingMap


@dataclass(frozen=True)
class SolverConfig:
    """Search-pruning parameters.

    Beam pruning controls runtime while preserving the underlying objective.  A
    state survives if it is within ``cost_margin`` of the best state at the same
    event, and at most ``beam_size`` states are retained.
    """

    beam_size: int = 5000
    cost_margin: float = 75.0


def final_pose_cost(pose: Pose, current_cost: float) -> float:
    """Small terminal preference for ending forward and in home position."""

    cost = current_cost
    cost -= 1.0 * (1.0 - min(abs(wrap_angle(pose.theta)) / 3.141592653589793, 1.0))
    if pose.lf == LEFT and pose.rf == RIGHT:
        cost -= 1.0
    return cost


def prune_beam(
    dp: dict[Pose, float],
    back: dict[Pose, tuple[Pose, Transition]],
    cfg: SolverConfig,
) -> tuple[dict[Pose, float], dict[Pose, tuple[Pose, Transition]]]:
    if not dp:
        return dp, back
    best = min(dp.values())
    kept = [(state, cost) for state, cost in dp.items() if cost <= best + cfg.cost_margin]
    kept.sort(key=lambda kv: kv[1])
    kept = kept[: cfg.beam_size]
    states = {s for s, _ in kept}
    return dict(kept), {s: back[s] for s in states}


def solve_chart(
    events: list[Event],
    timing: TimingMap,
    movement_model: MovementModel | None = None,
    cost_model: LinearCostModel | None = None,
    initial_pose: Pose = INITIAL_POSE,
    config: SolverConfig = SolverConfig(),
) -> list[PlanStep]:
    """Find the minimum-cost footwork plan for a chart event sequence."""

    movement_model = movement_model or MovementModel()
    cost_model = cost_model or LinearCostModel()

    dp: dict[Pose, float] = {initial_pose: 0.0}
    back_layers: list[dict[Pose, tuple[Pose, Transition]]] = []
    contexts: list[TransitionContext] = []
    prev_event: Event | None = None

    for event in events:
        if prev_event is None:
            dt_beats = 0.0
            dt_seconds = 0.25
            warped = False
        else:
            dt_beats = event.beat - prev_event.beat
            dt_seconds = timing.seconds_between(prev_event.beat, event.beat)
            warped = timing.is_warped(prev_event.beat, event.beat)

        ctx = TransitionContext(
            event=event,
            prev_event=prev_event,
            dt_beats=dt_beats,
            dt_seconds=dt_seconds,
            bpm=timing.bpm_at(event.beat),
            warped=warped,
        )

        next_dp: dict[Pose, float] = {}
        next_back: dict[Pose, tuple[Pose, Transition]] = {}

        for pose, old_total in dp.items():
            for tr in movement_model.legal_successors(pose, ctx, cost_model):
                total = old_total + tr.cost
                if tr.next not in next_dp or total < next_dp[tr.next]:
                    next_dp[tr.next] = total
                    next_back[tr.next] = (pose, tr)

        next_dp, next_back = prune_beam(next_dp, next_back, config)
        if not next_dp:
            raise RuntimeError(f"No legal transitions at beat {event.beat:.3f}, row={event.row!r}")

        dp = next_dp
        back_layers.append(next_back)
        contexts.append(ctx)
        prev_event = event

    best_final = min(dp, key=lambda p: final_pose_cost(p, dp[p]))
    steps: list[PlanStep] = []
    cur = best_final
    total = dp[cur]

    for i in reversed(range(len(events))):
        prev, tr = back_layers[i][cur]
        features = movement_model.transition_features(prev, tr.action, cur, contexts[i])
        weighted = cost_model.weighted_features(features)
        steps.append(
            PlanStep(
                event=events[i],
                action=tr.action,
                pose=cur,
                features=features,
                weighted_features=weighted,
                step_cost=tr.cost,
                total_cost=total,
            )
        )
        total -= tr.cost
        cur = prev

    steps.reverse()
    return steps
