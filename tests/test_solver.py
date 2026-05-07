from pathlib import Path

from ddr_footwork.actions import ActionModel
from ddr_footwork.costs import LinearCostModel
from ddr_footwork.motion import MovementModel
from ddr_footwork.simfile import choose_chart, parse_notes_block, parse_sm_file
from ddr_footwork.solver import SolverConfig, solve_chart
from ddr_footwork.timing import TimingMap


def test_solver_smoke_on_minimal_example():
    path = Path(__file__).resolve().parents[1] / "examples" / "minimal.sm"
    sm = parse_sm_file(path)
    chart = choose_chart(sm, difficulty="Hard")
    events = parse_notes_block(chart)
    plan = solve_chart(
        events,
        TimingMap.from_sm_tags(sm),
        MovementModel(ActionModel()),
        LinearCostModel("standard"),
        config=SolverConfig(beam_size=1000, cost_margin=100.0),
    )
    assert len(plan) == len(events)
    assert all(step.step_cost >= 0 for step in plan)
    assert all(step.weighted_features for step in plan)
    assert all(abs(sum(step.weighted_features.values()) - step.step_cost) < 1e-9 for step in plan)
