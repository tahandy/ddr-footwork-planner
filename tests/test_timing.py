from ddr_footwork.timing import TimingMap, TimingSegment


def test_seconds_between_constant_bpm():
    timing = TimingMap([TimingSegment(0.0, 120.0)])
    assert abs(timing.seconds_between(0.0, 4.0) - 2.0) < 1e-9


def test_seconds_between_bpm_change():
    timing = TimingMap([TimingSegment(0.0, 120.0), TimingSegment(2.0, 60.0)])
    # 0->2 at 120 bpm = 1 sec; 2->4 at 60 bpm = 2 sec.
    assert abs(timing.seconds_between(0.0, 4.0) - 3.0) < 1e-9


def test_stops_add_time():
    timing = TimingMap([TimingSegment(0.0, 120.0)], stops=[TimingSegment(2.0, 1.5)])
    assert abs(timing.seconds_between(0.0, 4.0) - 3.5) < 1e-9
