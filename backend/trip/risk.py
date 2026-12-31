from enum import Enum


class RiskLevel(str, Enum):
    LOW = "Low"
    MODERATE = "Moderate"
    HIGH = "High"
    SEVERE = "Severe"
    NO_TRAVEL = "No Travel"

    def __str__(self) -> str:
        return self.value


RISK_ORDER = [
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
]


def _wind_band(wind_mph: float) -> RiskLevel:
    if wind_mph < 25:
        return RiskLevel.LOW
    if wind_mph < 35:
        return RiskLevel.MODERATE
    if wind_mph < 45:
        return RiskLevel.HIGH
    if wind_mph < 55:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def _rain_band(rain_in_hr: float) -> RiskLevel:
    if rain_in_hr < 0.10:
        return RiskLevel.LOW
    if rain_in_hr < 0.25:
        return RiskLevel.MODERATE
    if rain_in_hr < 0.50:
        return RiskLevel.HIGH
    if rain_in_hr <= 1.00:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def _snow_band(snow_in_hr: float) -> RiskLevel:
    if snow_in_hr < 0.5:
        return RiskLevel.LOW
    if snow_in_hr < 1.0:
        return RiskLevel.MODERATE
    if snow_in_hr < 2.0:
        return RiskLevel.HIGH
    if snow_in_hr <= 3.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_risk(
    wind_mph: float, rain_in_hr: float, snow_in_hr: float, load_lbs: float
) -> RiskLevel:
    base = max(
        _wind_band(wind_mph),
        _rain_band(rain_in_hr),
        _snow_band(snow_in_hr),
        key=RISK_ORDER.index,
    )

    escalated = base
    if 45 <= wind_mph <= 54 and load_lbs > 30000:
        escalated = max(escalated, RiskLevel.NO_TRAVEL, key=RISK_ORDER.index)
    if 35 <= wind_mph <= 44 and load_lbs > 40000:
        escalated = max(escalated, RiskLevel.SEVERE, key=RISK_ORDER.index)

    return escalated
