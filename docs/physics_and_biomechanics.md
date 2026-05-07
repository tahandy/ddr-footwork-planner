# Physics and Biomechanics Notes

This model is not a full biomechanics simulator. It is a low-dimensional movement planner inspired by human constraints relevant to DDR.

## Coordinate system

The pad is represented with simple 2D coordinates:

```text
        Up    (0,  1)
Left (-1,0)   Right (1,0)
        Down  (0, -1)
```

Foot contacts are panel bitmasks. A normal contact has one panel; a bracket contact may have two panels.

## Foot motion

Foot travel is measured as Euclidean distance between contact centers. Timing-aware dynamics convert this into speed:

```text
foot_speed = foot_distance / Δt
```

Then the feature is normalized by a comfortable scale:

```text
foot_speed_norm_sq = (foot_speed / comfortable_foot_speed)^2
```

This makes a one-panel move in a slow interval cheap and the same move in a very fast interval expensive.

## Torso angle

The state includes torso yaw angle `theta`:

```text
θ = 0       facing screen / forward
θ > 0       rotated right
θ < 0       rotated left
```

The torso angle is quantized for dynamic programming, but it is treated conceptually as continuous.

## Preferred stance angle

The current stance model derives a preferred torso angle from the line from the left foot to the right foot. Home position, LF on Left and RF on Right, has preferred angle zero. Crossed or sideways foot placements imply nonzero preferred orientations.

The twist error is:

```text
twist_error = |wrap(preferred_theta - actual_theta)|
```

Persistent twist accumulates cost, so the optimizer naturally prefers patterns that unwind.

## Angular dynamics

Torso motion has velocity and acceleration features:

```text
omega = Δtheta / Δt
alpha = Δomega / Δt
```

Features are normalized:

```text
torso_omega_norm_sq = (omega / comfortable_torso_omega)^2
torso_alpha_norm_sq = (alpha / comfortable_torso_alpha)^2
```

This discourages unrealistic snap rotations without declaring them impossible.

## Stance stability

The model includes simple stance features:

- stance width;
- stance depth;
- crossing amount;
- hip-center offset;
- support instability.

These are intentionally simple placeholders. A future hip/leg model could compute richer strain and balance features without changing the solver.
