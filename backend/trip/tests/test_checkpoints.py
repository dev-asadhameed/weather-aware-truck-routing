from datetime import datetime, timedelta, timezone

import pytest

from trip.checkpoints import generate_checkpoints


def test_generates_checkpoint_every_interval_on_straight_route():
    # 3 points, 10 miles apart each (16093.4 m), 10 minutes apart each
    coords = [(0.0, 0.0), (0.0, 0.1449), (0.0, 0.2898)]  # ~10mi, ~10mi in longitude at equator
    dist_m = [16093.4, 16093.4]
    dur_s = [600, 600]
    dep = datetime(2026, 1, 1, tzinfo=timezone.utc)
    checkpoints = generate_checkpoints(coords, dist_m, dur_s, dep, interval_miles=10)
    assert len(checkpoints) == 2
    assert checkpoints[0].distance_miles == pytest.approx(10, abs=0.1)
    assert checkpoints[0].eta == dep + timedelta(seconds=600)
    assert checkpoints[1].distance_miles == pytest.approx(20, abs=0.1)
    assert checkpoints[0].segment_miles == pytest.approx(10, abs=0.1)
    assert checkpoints[1].segment_miles == pytest.approx(10, abs=0.1)


def test_short_route_still_yields_one_checkpoint():
    coords = [(0.0, 0.0), (0.0, 0.0869)]  # ~6 miles
    dist_m = [9656.0]
    dur_s = [500]
    dep = datetime(2026, 1, 1, tzinfo=timezone.utc)
    checkpoints = generate_checkpoints(coords, dist_m, dur_s, dep, interval_miles=10)
    assert len(checkpoints) == 1
    assert checkpoints[0].distance_miles == pytest.approx(6, abs=0.1)
    assert checkpoints[0].segment_miles == pytest.approx(6, abs=0.1)
