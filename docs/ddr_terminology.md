# DDR Terminology

This document defines project terminology as used by the planner.

## Panel

One of the four DDR singles arrows:

- Left
- Down
- Up
- Right

## Tap

A single note that must be hit at a particular time.

## Jump

Two simultaneous notes hit with two feet.

## Hold

A note that starts at one beat and must continue to be held until its release. In `.sm` files, `2` is a hold start and `3` is a hold end. Rolls, represented by `4`, are currently treated like hold starts.

## Jack

A repeated note or repeated same-foot action. Jacks may be correct in some charts but are generally expensive compared with comfortable alternation.

## Footswitch

A repeated panel hit with the opposite foot from the one currently occupying or recently occupying that panel. Footswitches are useful in some technical charts.

## Crossover

A pattern where a foot crosses over the body line, often requiring torso rotation. This project avoids a purely symbolic crossover rule and instead models crossing amount, twist error, and torso dynamics.

## Bracket

One foot hits two panels at once, such as Left+Down or Right+Up. The current grammar supports conservative DDR singles brackets:

```text
LF: Left+Down, Left+Up
RF: Right+Down, Right+Up
```

## Spin

A technique where the body rotates through larger angles, sometimes facing away from the screen. Spins are not explicitly modeled yet, but the torso-angle formulation is compatible with future spin support.

## Double-step

Using the same foot for consecutive non-jack steps where an alternating pattern might otherwise be expected. In this codebase, this is represented mostly through `action_jack` and `same_foot` features, but more precise double-step classification is future work.
