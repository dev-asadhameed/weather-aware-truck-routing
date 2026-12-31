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


def test_rank_routes_breaks_severe_mile_ties_on_fewest_high_miles():
    fewer_high = summarize_route(
        "fewer_high",
        [_cp(RiskLevel.HIGH, 10), _cp(RiskLevel.LOW, 40)],
        [(0, 0)],
        50,
        3000,
    )
    more_high = summarize_route(
        "more_high",
        [_cp(RiskLevel.HIGH, 30), _cp(RiskLevel.LOW, 20)],
        [(0, 0)],
        50,
        3000,
    )
    ranked = rank_routes([more_high, fewer_high])
    assert ranked[0].route_id == "fewer_high"


def test_rank_routes_breaks_severe_and_high_ties_on_lowest_avg_risk():
    lower_avg_risk = summarize_route(
        "lower_avg", [_cp(RiskLevel.LOW, 50)], [(0, 0)], 50, 3000
    )
    higher_avg_risk = summarize_route(
        "higher_avg",
        [_cp(RiskLevel.LOW, 25), _cp(RiskLevel.MODERATE, 25)],
        [(0, 0)],
        50,
        3000,
    )
    ranked = rank_routes([higher_avg_risk, lower_avg_risk])
    assert ranked[0].route_id == "lower_avg"


def test_rank_routes_breaks_remaining_ties_on_shortest_travel_time():
    slower = summarize_route("slower", [_cp(RiskLevel.LOW, 50)], [(0, 0)], 50, 4000)
    faster = summarize_route("faster", [_cp(RiskLevel.LOW, 50)], [(0, 0)], 50, 3000)
    ranked = rank_routes([slower, faster])
    assert ranked[0].route_id == "faster"


def test_rank_routes_handles_fewer_than_three_routes():
    single = summarize_route("only", [_cp(RiskLevel.LOW, 10)], [(0, 0)], 10, 600)
    ranked = rank_routes([single])
    assert len(ranked) == 1
    assert ranked[0].recommended is True
