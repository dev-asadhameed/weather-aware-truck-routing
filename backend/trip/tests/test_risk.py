import pytest

from trip.risk import RiskLevel, classify_risk


@pytest.mark.parametrize(
    "level,expected",
    [
        (RiskLevel.LOW, "Low"),
        (RiskLevel.MODERATE, "Moderate"),
        (RiskLevel.HIGH, "High"),
        (RiskLevel.SEVERE, "Severe"),
        (RiskLevel.NO_TRAVEL, "No Travel"),
    ],
)
def test_str_returns_the_brief_wording_not_the_enum_repr(level, expected):
    # DRF's CharField (and anything else calling str()) must see "Low", not
    # "RiskLevel.LOW" — Enum.__str__ shadows the str mixin by default.
    assert str(level) == expected


@pytest.mark.parametrize(
    "wind,rain,snow,load,expected",
    [
        (10, 0, 0, 10000, RiskLevel.LOW),
        (24.9, 0, 0, 10000, RiskLevel.LOW),
        (25, 0, 0, 10000, RiskLevel.MODERATE),
        (34.9, 0, 0, 10000, RiskLevel.MODERATE),
        (35, 0, 0, 10000, RiskLevel.HIGH),
        (44.9, 0, 0, 10000, RiskLevel.HIGH),
        (45, 0, 0, 10000, RiskLevel.SEVERE),
        (54.9, 0, 0, 10000, RiskLevel.SEVERE),
        (55, 0, 0, 10000, RiskLevel.NO_TRAVEL),
        (0, 0.09, 0, 10000, RiskLevel.LOW),
        (0, 0.10, 0, 10000, RiskLevel.MODERATE),
        (0, 0.25, 0, 10000, RiskLevel.HIGH),
        (0, 0.50, 0, 10000, RiskLevel.SEVERE),
        (0, 1.00, 0, 10000, RiskLevel.SEVERE),  # inclusive top of Severe
        (0, 1.01, 0, 10000, RiskLevel.NO_TRAVEL),
        (0, 0, 0.49, 10000, RiskLevel.LOW),
        (0, 0, 0.5, 10000, RiskLevel.MODERATE),
        (0, 0, 1.0, 10000, RiskLevel.HIGH),
        (0, 0, 2.0, 10000, RiskLevel.SEVERE),
        (0, 0, 3.0, 10000, RiskLevel.SEVERE),  # inclusive top of Severe
        (0, 0, 3.01, 10000, RiskLevel.NO_TRAVEL),
        (45, 0, 0, 30000, RiskLevel.SEVERE),  # wind band alone, no escalation (load not > 30000)
        (45, 0, 0, 30001, RiskLevel.NO_TRAVEL),  # escalates
        (35, 0, 0, 40000, RiskLevel.HIGH),  # wind band alone, no escalation (load not > 40000)
        (35, 0, 0, 40001, RiskLevel.SEVERE),  # escalates
        (56, 0, 0, 1, RiskLevel.NO_TRAVEL),  # >=55 is No Travel regardless of load
        (35, 1.01, 0, 40001, RiskLevel.NO_TRAVEL),  # rain alone worse already; never downgrades
        (54.9, 0, 0, 30001, RiskLevel.NO_TRAVEL),  # fractional wind inside the 45-54 band escalates
        (44.9, 0, 0, 40001, RiskLevel.SEVERE),  # fractional wind inside the 35-44 band escalates
    ],
)
def test_classify_risk(wind, rain, snow, load, expected):
    assert classify_risk(wind, rain, snow, load) == expected
