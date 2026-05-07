import math

from ddr_footwork.encoding import DOWN, LEFT, RIGHT, UP, mask_center, mask_distance, mask_to_panels
from ddr_footwork.geometry import analyze_stance, candidate_next_thetas


def test_mask_to_panels_and_centers():
    assert mask_to_panels(LEFT | UP) == ("Left", "Up")
    assert mask_center(LEFT) == (-1.0, 0.0)
    assert mask_center(LEFT | UP) == (-0.5, 0.5)


def test_mask_distance_between_contact_centers():
    assert mask_distance(LEFT, RIGHT) == 2.0
    assert math.isclose(mask_distance(LEFT | DOWN, UP | RIGHT), math.sqrt(2.0))


def test_analyze_neutral_home_stance():
    stance = analyze_stance(LEFT, RIGHT, 0.0)

    assert stance.preferred_theta == 0.0
    assert stance.stance_width == 2.0
    assert stance.stance_depth == 0.0
    assert stance.crossing_amount == 0.0
    assert stance.hip_offset == 0.0
    assert stance.support_instability == 0.0


def test_candidate_next_thetas_returns_sorted_unique_quantized_candidates():
    def coarse_quantize(theta: float) -> int:
        return round(theta)

    assert candidate_next_thetas(0.0, 0.2, coarse_quantize) == [0]
    assert candidate_next_thetas(0.0, 2.4, coarse_quantize) == [0, 1, 2]
