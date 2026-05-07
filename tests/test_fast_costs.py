from ddr_footwork.actions import ActionModel
from ddr_footwork.costs import LinearCostModel
from ddr_footwork.encoding import DOWN, LEFT
from ddr_footwork.fast_costs import NUMBA_AVAILABLE
from ddr_footwork.models import Event, INITIAL_POSE, TransitionContext
from ddr_footwork.motion import MovementModel


def test_transition_cost_matches_feature_dict_cost_for_successors():
    movement = MovementModel(ActionModel())
    cost_model = LinearCostModel(use_numba=False)
    context = TransitionContext(
        event=Event(1.0, "1100", LEFT | DOWN, 0, 0),
        prev_event=None,
        dt_beats=1.0,
        dt_seconds=0.5,
        bpm=120.0,
        warped=False,
    )

    transitions = list(movement.legal_successors(INITIAL_POSE, context, cost_model))

    assert transitions
    for tr in transitions:
        features = movement.transition_features(INITIAL_POSE, tr.action, tr.next, context)
        assert abs(cost_model.cost(features) - tr.cost) < 1e-9


def test_numba_transition_cost_matches_pure_python_when_available():
    if not NUMBA_AVAILABLE:
        return

    movement = MovementModel(ActionModel())
    context = TransitionContext(
        event=Event(1.0, "1100", LEFT | DOWN, 0, 0),
        prev_event=None,
        dt_beats=1.0,
        dt_seconds=0.5,
        bpm=120.0,
        warped=False,
    )
    pure_model = LinearCostModel(use_numba=False)
    numba_model = LinearCostModel(use_numba=True)
    transitions = list(movement.legal_successors(INITIAL_POSE, context, pure_model))

    assert transitions
    for tr in transitions:
        numba_cost = numba_model.transition_cost(
            INITIAL_POSE,
            tr.action,
            tr.next,
            context,
            movement.scales,
        )
        assert abs(numba_cost - tr.cost) < 1e-9
