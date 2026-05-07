from ddr_footwork.actions import ActionModel
from ddr_footwork.encoding import DOWN, FOOT_L, LEFT, RIGHT, qomega, qtheta
from ddr_footwork.models import ActionType, Event, Pose


def pose_with_left_last() -> Pose:
    return Pose(
        lf=LEFT,
        rf=RIGHT,
        theta_q=qtheta(0),
        omega_q=qomega(0),
        hold_lf=0,
        hold_rf=0,
        last_foot=FOOT_L,
    )


def test_same_panel_same_foot_is_jack():
    actions = list(ActionModel().legal_actions(pose_with_left_last(), Event(1.0, "1000", LEFT, 0, 0)))

    left_foot_left_panel = next(action for action in actions if action.lf_hits == LEFT)
    right_foot_left_panel = next(action for action in actions if action.rf_hits == LEFT)

    assert left_foot_left_panel.action_type == ActionType.JACK
    assert right_foot_left_panel.action_type == ActionType.FOOTSWITCH


def test_same_foot_different_panel_is_tap_not_jack():
    actions = list(ActionModel().legal_actions(pose_with_left_last(), Event(1.0, "0100", DOWN, 0, 0)))

    left_foot_down_panel = next(action for action in actions if action.lf_hits == DOWN)

    assert left_foot_down_panel.action_type == ActionType.TAP
