from dataclasses import dataclass

from trip.checkpoints import Checkpoint
from trip.risk import RISK_ORDER, RiskLevel


@dataclass
class ClassifiedCheckpoint(Checkpoint):
    risk: RiskLevel = RiskLevel.LOW
    wind_mph: float = 0.0
    rain_in_hr: float = 0.0
    snow_in_hr: float = 0.0


@dataclass
class RouteRiskSummary:
    route_id: str
    checkpoints: list[ClassifiedCheckpoint]
    route_geometry: list[tuple[float, float]]
    total_distance_miles: float
    total_duration_s: float
    severe_miles: float
    high_miles: float
    avg_risk_score: float
    recommended: bool = False
    caution: bool = False


def summarize_route(
    route_id: str,
    checkpoints: list[ClassifiedCheckpoint],
    route_geometry: list[tuple[float, float]],
    total_distance_miles: float,
    total_duration_s: float,
) -> RouteRiskSummary:
    severe_miles = sum(
        cp.segment_miles for cp in checkpoints if cp.risk in (RiskLevel.SEVERE, RiskLevel.NO_TRAVEL)
    )
    high_miles = sum(cp.segment_miles for cp in checkpoints if cp.risk == RiskLevel.HIGH)

    total_segment_miles = sum(cp.segment_miles for cp in checkpoints)
    if total_segment_miles > 0:
        avg_risk_score = (
            sum(RISK_ORDER.index(cp.risk) * cp.segment_miles for cp in checkpoints)
            / total_segment_miles
        )
    else:
        avg_risk_score = 0.0

    return RouteRiskSummary(
        route_id=route_id,
        checkpoints=checkpoints,
        route_geometry=route_geometry,
        total_distance_miles=total_distance_miles,
        total_duration_s=total_duration_s,
        severe_miles=severe_miles,
        high_miles=high_miles,
        avg_risk_score=avg_risk_score,
    )


def rank_routes(summaries: list[RouteRiskSummary]) -> list[RouteRiskSummary]:
    ranked = sorted(
        summaries,
        key=lambda s: (s.severe_miles, s.high_miles, s.avg_risk_score, s.total_duration_s),
    )
    ranked = [
        RouteRiskSummary(
            route_id=s.route_id,
            checkpoints=s.checkpoints,
            route_geometry=s.route_geometry,
            total_distance_miles=s.total_distance_miles,
            total_duration_s=s.total_duration_s,
            severe_miles=s.severe_miles,
            high_miles=s.high_miles,
            avg_risk_score=s.avg_risk_score,
            recommended=(i == 0),
            caution=(i == 0 and s.severe_miles > 0),
        )
        for i, s in enumerate(ranked)
    ]
    return ranked
