"""Legal action grammar for DDR foot assignment.

The action grammar defines *hard feasibility*: which foot contacts are considered
legal candidates for a chart event.  Style preferences do not belong here; those
belong in the feature/cost model.  For example, a bracket may be legal but
expensive under a beginner profile.
"""

from __future__ import annotations

from itertools import product
from typing import Iterable

from .encoding import DOWN, FOOT_L, FOOT_R, LEFT, PANEL_BITS, RIGHT, UP, mask_to_panels, popcount
from .models import Action, ActionType, Event, Pose

# Conservative first-pass bracket model for DDR singles.
# The left foot can naturally bracket the left side with a vertical panel; the
# right foot can naturally bracket the right side with a vertical panel.
LEGAL_BRACKETS = {
    FOOT_L: {LEFT | DOWN, LEFT | UP},
    FOOT_R: {RIGHT | DOWN, RIGHT | UP},
}


class ActionModel:
    """Generate legal foot assignments for chart events."""

    def __init__(self, allow_brackets: bool = True):
        self.allow_brackets = allow_brackets

    def legal_actions(self, pose: Pose, event: Event) -> Iterable[Action]:
        """Yield legal actions satisfying ``event`` from ``pose``.

        This generator only considers panel hits. Hold constraints are enforced
        by the movement model because they depend on the resulting pose.
        """

        hit_bits = [PANEL_BITS[panel] for panel in mask_to_panels(event.hit_mask)]

        if not hit_bits:
            action_type = ActionType.HOLD_RELEASE if event.hold_end_mask else ActionType.NONE
            yield Action(0, 0, action_type)
            return

        if len(hit_bits) > 2:
            # More than two panels requires hands, quads, or exotic brackets.
            return

        for choices in product((FOOT_L, FOOT_R), repeat=len(hit_bits)):
            lf_hits = 0
            rf_hits = 0
            for bit, foot in zip(hit_bits, choices):
                if foot == FOOT_L:
                    lf_hits |= bit
                else:
                    rf_hits |= bit

            if not self._contacts_are_legal(lf_hits, rf_hits):
                continue

            yield Action(lf_hits, rf_hits, self._classify_action(pose, event, lf_hits, rf_hits))

    def _contacts_are_legal(self, lf_hits: int, rf_hits: int) -> bool:
        if lf_hits and popcount(lf_hits) > 1:
            if not self.allow_brackets or lf_hits not in LEGAL_BRACKETS[FOOT_L]:
                return False
        if rf_hits and popcount(rf_hits) > 1:
            if not self.allow_brackets or rf_hits not in LEGAL_BRACKETS[FOOT_R]:
                return False
        return True

    def _classify_action(self, pose: Pose, event: Event, lf_hits: int, rf_hits: int) -> ActionType:
        if event.hold_start_mask:
            return ActionType.HOLD_START
        if lf_hits and rf_hits:
            return ActionType.JUMP
        if popcount(lf_hits) > 1 or popcount(rf_hits) > 1:
            return ActionType.BRACKET

        hit = lf_hits or rf_hits
        if not hit:
            return ActionType.NONE

        new_foot = FOOT_L if lf_hits else FOOT_R
        old_same_panel_foot = None
        if pose.lf & hit:
            old_same_panel_foot = FOOT_L
        if pose.rf & hit:
            old_same_panel_foot = FOOT_R
        if old_same_panel_foot is not None and old_same_panel_foot != new_foot:
            return ActionType.FOOTSWITCH
        if old_same_panel_foot == new_foot:
            return ActionType.JACK
        return ActionType.TAP
