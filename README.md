# DDR Footwork Planner

A timing-aware, motion-inspired foot-assignment planner for Dance Dance Revolution / StepMania `*.sm` simfiles.

The project models foot assignment as a **weighted finite-state shortest-path problem**. Given a chart, it searches over hidden player poses and foot actions, then chooses the minimum-cost path according to physically interpretable features: foot travel, foot speed, torso rotation, twist error, stance geometry, brackets, jacks, footswitches, and holds.

This repository is intentionally designed for continued agentic development. See [`AGENTS.md`](AGENTS.md) and the documents in [`docs/`](docs/).

## Install

```bash
python -m pip install -e .
```

For development:

```bash
python -m pip install -e '.[dev]'
pytest
```

## CLI usage

```bash
ddr-plan path/to/song.sm --difficulty Hard --csv footing.csv
```

Variants:

```bash
ddr-plan song.sm --difficulty Challenge --profile technical
ddr-plan song.sm --difficulty Hard --profile beginner --no-brackets
ddr-plan song.sm --difficulty Hard --beam-size 10000 --cost-margin 100
```

## Conceptual pipeline

```text
StepMania .sm file
  -> timing map + chart events
  -> legal foot-action grammar
  -> physical motion model
  -> feature extraction
  -> linear weighted cost model
  -> beam-pruned Viterbi / shortest path
  -> annotated foot plan + diagnostics
```

## Current status

This is a serious prototype, not a finished DDR technique oracle. The architecture is stable enough for iterative improvement, but the weights, stance geometry, and action grammar still need validation against canonical DDR patterns and human-labeled examples.

## Repository layout

```text
src/ddr_footwork/
  actions.py       Legal action grammar
  cli.py           Command-line interface
  costs.py         Linear feature cost model and profiles
  diagnostics.py   Printing and CSV export
  encoding.py      Panel/foot/angle encoding helpers
  geometry.py      Stance and torso geometry
  models.py        Core dataclasses
  simfile.py       StepMania .sm parser
  solver.py        Beam-pruned dynamic programming solver
  timing.py        BPM/stop/delay/warp timing map

docs/
  mathematics.md
  physics_and_biomechanics.md
  ddr_terminology.md
  algorithms.md
  future_work.md
```
