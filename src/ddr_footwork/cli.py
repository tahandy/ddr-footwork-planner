"""Command-line interface for the DDR footwork planner."""

from __future__ import annotations

import argparse

from .actions import ActionModel
from .costs import LinearCostModel, WEIGHT_PROFILES
from .diagnostics import action_string, export_plan_csv, pose_string, top_weighted_features
from .motion import MovementModel
from .simfile import choose_chart, parse_notes_block, parse_sm_file
from .solver import SolverConfig, solve_chart
from .timing import TimingMap


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Plan DDR foot assignments for StepMania .sm files.")
    parser.add_argument("sm_file")
    parser.add_argument("--difficulty", default=None)
    parser.add_argument("--index", type=int, default=0)
    parser.add_argument("--profile", default="standard", choices=sorted(WEIGHT_PROFILES))
    parser.add_argument("--no-brackets", action="store_true")
    parser.add_argument("--beam-size", type=int, default=5000)
    parser.add_argument("--cost-margin", type=float, default=75.0)
    parser.add_argument("--csv", default=None, help="Optional CSV diagnostics output path.")
    return parser


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)

    sm = parse_sm_file(args.sm_file)
    timing = TimingMap.from_sm_tags(sm)
    chart = choose_chart(sm, difficulty=args.difficulty, index=args.index)
    events = parse_notes_block(chart)

    movement = MovementModel(action_model=ActionModel(allow_brackets=not args.no_brackets))
    cost_model = LinearCostModel(profile=args.profile)
    config = SolverConfig(beam_size=args.beam_size, cost_margin=args.cost_margin)
    plan = solve_chart(events, timing, movement, cost_model, config=config)

    print(f"Title: {sm.get('TITLE', '(unknown)')}")
    print(f"Chart: {chart['step_type']} / {chart['difficulty']} / meter {chart['meter']}")
    print(f"Profile: {args.profile}")
    print()

    for step in plan:
        print(
            f"beat={step.event.beat:8.3f} "
            f"row={step.event.row} "
            f"{action_string(step.action):28s} "
            f"{pose_string(step.pose):55s} "
            f"cost={step.step_cost:8.3f} "
            f"{top_weighted_features(step.weighted_features)}"
        )

    if args.csv:
        export_plan_csv(plan, args.csv)
        print(f"\nWrote CSV: {args.csv}")


if __name__ == "__main__":
    main()
