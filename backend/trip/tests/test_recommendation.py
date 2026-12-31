from datetime import datetime, timezone

from trip.recommendation import ClassifiedCheckpoint, rank_routes, summarize_route
from trip.risk import RiskLevel


def _cp(risk, segment_miles):
    return ClassifiedCheckpoint(
        sequence=0,
        distance_miles=0,
        lat=0,
        lon=0,
        eta=datetime(2026, 1, 1, tzinfo=timezone.utc),
        segment_miles=segment_miles,
        risk=risk,
        wind_mph=0,
        rain_in_hr=0,
        snow_in_hr=0,
    )


def test_summarize_route_counts_severe_and_no_travel_together():
    checkpoints = [_cp(RiskLevel.SEVERE, 10), _cp(RiskLevel.NO_TRAVEL, 5), _cp(RiskLevel.LOW, 20)]
    summary = summarize_route("r1", checkpoints, [(0, 0)], 35, 3600)
    assert summary.severe_miles == 15
    assert summary.high_miles == 0


def test_rank_routes_prefers_fewest_severe_miles():
    low_risk = summarize_route("low", [_cp(RiskLevel.LOW, 50)], [(0, 0)], 50, 3000)
    high_risk = summarize_route("high", [_cp(RiskLevel.SEVERE, 50)], [(0, 0)], 50, 2000)
    ranked = rank_routes([high_risk, low_risk])
    assert ranked[0].route_id == "low"
    assert ranked[0].recommended is True
    assert ranked[1].recommended is False


def test_rank_routes_sets_caution_when_recommended_route_has_severe_miles():
    only_option = summarize_route("only", [_cp(RiskLevel.SEVERE, 50)], [(0, 0)], 50, 3000)
    ranked = rank_routes([only_option])
    assert ranked[0].recommended is True
    assert ranked[0].caution is True


def test_rank_routes_handles_fewer_than_three_routes():
    single = summarize_route("only", [_cp(RiskLevel.LOW, 10)], [(0, 0)], 10, 600)
    ranked = rank_routes([single])
    assert len(ranked) == 1
    assert ranked[0].recommended is True
