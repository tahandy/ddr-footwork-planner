# Algorithms

## Layered shortest path

The chart creates a layered directed graph:

```text
Layer 0: initial pose
Layer 1: poses after event 1
Layer 2: poses after event 2
...
Layer T: poses after event T
```

Each edge is a transition:

```text
(prev_pose, action, next_pose)
```

The edge cost is computed from transition features.

## Viterbi recurrence

For each event `t`:

```text
dp_t[next_pose] = min over prev_pose/actions {
    dp_{t-1}[prev_pose] + cost(prev_pose, action, next_pose)
}
```

A backpointer table records the best predecessor for each pose. At the end, the best final pose is selected and the path is reconstructed backwards.

## Beam pruning

The state space can grow quickly because foot contacts, holds, torso angle, and angular velocity all contribute to state identity.

Beam pruning keeps only states that are competitive at each event:

```text
keep states with cost <= best_cost + margin
keep at most beam_size states
```

This is approximate but practical. Increasing beam size and margin makes the result closer to exact dynamic programming.

## Timing integration

Physical time between beats is computed by integrating BPM segments:

```text
seconds = ∫ 60 / bpm(beat) dbeat
```

Stops and delays inside the interval add real time. Warps are flagged in the transition context.

## Feature extraction

The feature extractor computes physical and DDR-specific quantities:

```text
foot movement
foot speed squared
torso rotation
torso angular velocity squared
torso angular acceleration squared
twist error
stance geometry
bracket/jump/jack/footswitch labels
hold activity
```

The solver does not know what any of these mean. It only consumes the resulting scalar edge cost.
