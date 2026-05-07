# AGENTS.md — Codex Development Guide

## Project goal

Build a robust, explainable DDR/StepMania foot-placement planner. The system should assign Left Foot / Right Foot labels to chart notes using a mathematically clean sequence optimization model, not an accumulating pile of special-case heuristics.

## Core formulation

The planner solves:

```text
argmin over poses/actions  Σ_t θᵀ φ(x_{t-1}, a_t, x_t, y_t, Δt_t)
```

where:

- `y_t` is the observed chart event.
- `x_t` is the hidden player pose after the event.
- `a_t` is the foot action used to satisfy the event.
- `φ(...)` is a feature vector describing physical and DDR-specific properties.
- `θ` is a style/profile weight vector.

Keep this separation sacred:

1. **ActionModel**: generates legal actions.
2. **MovementModel**: applies actions and generates successor poses.
3. **Feature extractor**: describes transitions.
4. **Cost model**: scores features.
5. **Solver**: performs Viterbi/shortest-path search.

Do not put DDR technique rules directly into the solver.

## Coding style

- Use typed dataclasses for domain objects.
- Keep modules small and highly documented.
- Preserve hashability of `Pose`, `Action`, and `Event` objects.
- Prefer pure functions for geometry and features.
- Keep CLI thin; logic belongs in library modules.
- Add tests for every bug fix and new feature.

## High-priority TODOs

1. Validate against canonical short patterns:
   - streams
   - staircases
   - candles
   - jacks
   - gallops
   - crossovers
   - holds
   - brackets
   - footswitches
2. Improve stance geometry:
   - better torso-angle inference
   - leg crossing strain
   - hip-center model
   - stance support/stability
3. Improve action grammar:
   - bracket legality by foot and panel pair
   - optional hands/quads support
   - mines as avoidance constraints
4. Add `.ssc` support.
5. Add labeled-data weight fitting.
6. Add visualization tools.

## Testing instructions

Use the repo-local virtual environment. If it does not exist, create it and install
the package with development dependencies:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e '.[dev]'
```

Run:

```bash
.venv/bin/python -m pytest
```

For CLI smoke tests:

```bash
.venv/bin/python -m ddr_footwork.cli examples/minimal.sm --difficulty Hard --csv /tmp/footing.csv
```

## Important design constraints

- Avoid hard impossibility unless something is truly mechanically impossible.
- Prefer soft penalties for uncomfortable but possible movements.
- Use timing-aware speed/acceleration features rather than raw distance alone.
- Keep all costs inspectable via diagnostics.
- Beam pruning is allowed, but should not alter the conceptual optimization objective.

## Good next PRs

- Add a `tests/patterns/` suite with hand-authored expected footings.
- Split profile weights into YAML or TOML config.
- Add JSON export alongside CSV.
- Add an HTML diagnostic report for one chart.
- Add a small chart visualization with foot labels.
