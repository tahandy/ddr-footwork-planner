# Mathematical Formulation

The planner treats DDR foot assignment as a weighted finite-state shortest-path problem.

For a sequence of observed chart events:

```text
y_1, y_2, ..., y_T
```

we infer a hidden sequence of player poses and actions:

```text
x_0, a_1, x_1, a_2, x_2, ..., a_T, x_T
```

The selected plan minimizes:

```text
argmin Σ_t θᵀ φ(x_{t-1}, a_t, x_t, y_t, Δt_t)
```

where:

- `x_t` is the hidden pose after event `t`.
- `a_t` is the foot action used at event `t`.
- `y_t` is the observed chart event.
- `Δt_t` is the physical time since the previous event.
- `φ` is a feature vector.
- `θ` is a vector of style weights.

## Why this formulation?

A greedy algorithm fails because DDR footing is globally contextual. A crossover may be good if it unwinds naturally two notes later. A double-step may be bad in a stream but correct if it prevents an excessive twist. Dynamic programming gives the planner access to the future while keeping inference exact within the retained state space.

## Finite-state approximation

Human motion is continuous, but exact continuous trajectory optimization is unnecessary for a practical chart planner. The implementation discretizes only the state components needed for dynamic programming:

- foot contacts are panel bitmasks;
- torso angle is quantized;
- torso angular velocity is quantized.

This creates a finite graph layered by chart event. Viterbi decoding then finds the minimum-cost path through the graph.

## Hard constraints vs soft costs

The implementation separates feasibility from preference:

- **Hard constraints** reject impossible or unsupported actions.
- **Soft costs** penalize awkward but possible movement.

Examples of hard constraints:

- held panels cannot be abandoned by the holding foot;
- a two-panel bracket must be one of the supported bracket masks;
- more than two simultaneous panels are currently unsupported.

Examples of soft costs:

- high foot speed;
- high torso angular velocity;
- high torso angular acceleration;
- twist between torso angle and stance-preferred angle;
- jacks;
- brackets;
- crossing amount.

## Linear scoring

The current cost model is linear:

```text
cost = θᵀ φ
```

This keeps the model inspectable. Every chosen transition can report both raw feature values and weighted feature contributions.

Future work may replace the linear model with learned nonlinear scoring, but the linear model is the right starting point for debugging and calibration.
