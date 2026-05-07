from pathlib import Path

from ddr_footwork.simfile import choose_chart, parse_notes_block, parse_sm_file
from ddr_footwork.encoding import LEFT, DOWN, UP, RIGHT


def test_parse_minimal_example():
    path = Path(__file__).resolve().parents[1] / "examples" / "minimal.sm"
    sm = parse_sm_file(path)
    chart = choose_chart(sm, difficulty="Hard")
    events = parse_notes_block(chart)
    assert len(events) == 6
    assert events[0].hit_mask == LEFT
    assert events[1].hit_mask == DOWN
    assert events[2].hit_mask == UP
    assert events[3].hit_mask == RIGHT
    assert events[4].hit_mask == (LEFT | RIGHT)
