from datetime import datetime, timezone

import pytest
import responses

from trip.providers.open_meteo import OpenMeteoWeatherProvider


@responses.activate
def test_get_forecast_converts_units_and_matches_hour():
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json={
            "hourly": {
                "time": ["2026-01-01T00:00", "2026-01-01T01:00"],
                "wind_speed_10m": [10.0, 40.0],
                "rain": [0.0, 12.7],  # 12.7mm/h == 0.5 in/hr
                "snowfall": [0.0, 2.54],  # 2.54cm/h == 1.0 in/hr
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 1, 15, tzinfo=timezone.utc)  # truncates to 01:00 bucket
    readings = provider.get_forecast([(41.85, -87.65, eta)])
    assert len(readings) == 1
    assert readings[0].wind_mph == pytest.approx(40.0)
    assert readings[0].rain_in_hr == pytest.approx(0.5, abs=0.01)
    assert readings[0].snow_in_hr == pytest.approx(1.0, abs=0.01)


@responses.activate
def test_requests_wind_speed_in_mph_explicitly():
    # Open-Meteo's default wind unit is km/h; without requesting mph explicitly,
    # a response value of (say) 51.1 would be km/h (31.8 mph) misread as 51.1 mph.
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json={
            "hourly": {
                "time": ["2026-01-01T00:00"],
                "wind_speed_10m": [31.8],
                "rain": [0.0],
                "snowfall": [0.0],
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc)
    readings = provider.get_forecast([(41.85, -87.65, eta)])

    assert "wind_speed_unit=mph" in responses.calls[0].request.url
    assert readings[0].wind_mph == pytest.approx(31.8)
