# Future Work and TODO

## Validation corpus

Create short hand-authored patterns with expected or acceptable footings:

- alternating streams;
- staircases;
- candles;
- jacks;
- gallops;
- crossovers;
- footswitches;
- holds;
- brackets;
- spin-like patterns;
- doublestep-required patterns.

## Better stance geometry

The current geometry is intentionally simple. Improve it with:

- explicit hip center and leg vectors;
- left/right leg crossing strain;
- foot orientation, not just contact center;
- support polygon and balance margin;
- preferred torso angle learned or calibrated from examples.

## Action grammar improvements

- Add optional hands/quads support.
- Better distinguish jacks from double-steps.
- Improve bracket legality by player style and pad geometry.
- Treat mines as avoidance constraints.
- Add support for pump/doubles/other chart types.

## Timing completeness

- Improve offset/absolute time reporting.
- Add `.ssc` support.
- Clarify exact semantics for warps in physical foot planning.

## Calibration

Weights are currently hand-tuned guesses. Add:

- profile config files;
- supervised fitting from human-labeled charts;
- pairwise preference fitting;
- player-specific profiles;
- automatic weight reports.

## Visualization

- HTML chart report.
- Beat timeline with foot labels.
- Cost contribution plots.
- Torso angle/omega plots.
- Pad-state animation.

## Performance

- Profile dense charts.
- Add state deduplication metrics.
- Add optional Cython/Numba acceleration only if needed.
- Add exact-vs-beam comparison tools.
