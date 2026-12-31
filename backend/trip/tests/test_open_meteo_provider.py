from datetime import datetime, timezone

import pytest
import requests
import responses

from trip.providers import open_meteo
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


@responses.activate
def test_clamps_to_last_available_hour_when_eta_exceeds_the_forecast_window():
    # A long multi-day trip departing near the edge of the 14-day window the
    # serializer allows can produce an ETA past Open-Meteo's 16-day forecast.
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json={
            "hourly": {
                "time": ["2026-01-01T00:00", "2026-01-01T01:00"],
                "wind_speed_10m": [10.0, 20.0],
                "rain": [0.0, 0.0],
                "snowfall": [0.0, 0.0],
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider()
    far_future_eta = datetime(2026, 6, 1, tzinfo=timezone.utc)
    readings = provider.get_forecast([(41.85, -87.65, far_future_eta)])

    assert len(readings) == 1
    assert readings[0].wind_mph == pytest.approx(20.0)  # clamped to the last hour, not an error


@responses.activate
def test_chunks_requests_so_the_url_never_grows_unbounded(monkeypatch):
    # A long, dense route (e.g. a 10-mile interval on a cross-country trip)
    # can produce hundreds of distinct locations; one all-in-one GET risks a
    # URL-too-long rejection. Force a tiny chunk size to test the splitting
    # logic without constructing hundreds of fake points.
    monkeypatch.setattr(open_meteo, "LOCATION_CHUNK_SIZE", 2)

    def make_hourly_response(wind_values):
        return {
            "hourly": {
                "time": ["2026-01-01T00:00"],
                "wind_speed_10m": wind_values,
                "rain": [0.0] * len(wind_values),
                "snowfall": [0.0] * len(wind_values),
            }
        }

    # 3 distinct locations, chunk size 2 -> expect 2 requests (2 locations, then 1)
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json=[make_hourly_response([10.0]), make_hourly_response([20.0])],
        status=200,
    )
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json=make_hourly_response([30.0]),
        status=200,
    )

    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc)
    points = [(10.0, -10.0, eta), (20.0, -20.0, eta), (30.0, -30.0, eta)]
    readings = provider.get_forecast(points)

    assert len(responses.calls) == 2
    assert [r.wind_mph for r in readings] == [10.0, 20.0, 30.0]


@responses.activate
def test_uses_customer_api_with_key_param_when_api_key_is_configured():
    # The free, keyless endpoint rate-limits per source IP; an API key
    # moves rate limiting to the account instead, which isolates us from
    # Render's shared-IP noise (see DECISIONS.md §11).
    responses.add(
        responses.GET,
        open_meteo.CUSTOMER_FORECAST_URL,
        json={
            "hourly": {
                "time": ["2026-01-01T00:00"],
                "wind_speed_10m": [12.0],
                "rain": [0.0],
                "snowfall": [0.0],
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider(api_key="test-key-123")
    eta = datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc)
    readings = provider.get_forecast([(41.85, -87.65, eta)])

    assert readings[0].wind_mph == pytest.approx(12.0)
    assert "apikey=test-key-123" in responses.calls[0].request.url
    assert open_meteo.FREE_FORECAST_URL not in responses.calls[0].request.url


@responses.activate
def test_retries_on_429_then_succeeds(monkeypatch):
    # Render's free tier shares outbound IPs across tenants; Open-Meteo's
    # per-IP rate limit for unauthenticated requests can trip from someone
    # else's traffic. A bounded retry absorbs that transient 429 instead of
    # failing the whole search.
    monkeypatch.setattr(open_meteo.time, "sleep", lambda _seconds: None)
    responses.add(responses.GET, "https://api.open-meteo.com/v1/forecast", status=429)
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json={
            "hourly": {
                "time": ["2026-01-01T00:00"],
                "wind_speed_10m": [15.0],
                "rain": [0.0],
                "snowfall": [0.0],
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc)
    readings = provider.get_forecast([(41.85, -87.65, eta)])

    assert len(responses.calls) == 2
    assert readings[0].wind_mph == pytest.approx(15.0)


@responses.activate
def test_retry_delay_honors_retry_after_header(monkeypatch):
    sleep_calls = []
    monkeypatch.setattr(open_meteo.time, "sleep", sleep_calls.append)
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        status=429,
        headers={"Retry-After": "5"},
    )
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json={
            "hourly": {
                "time": ["2026-01-01T00:00"],
                "wind_speed_10m": [15.0],
                "rain": [0.0],
                "snowfall": [0.0],
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc)
    provider.get_forecast([(41.85, -87.65, eta)])

    assert sleep_calls == [5.0]


@responses.activate
def test_retry_delay_is_capped_even_with_a_larger_retry_after_header(monkeypatch):
    # A large Retry-After (or a late exponential-backoff step) must not be
    # allowed to outlast gunicorn's request timeout -- better to fail fast
    # with the existing honest 502 than have the worker killed mid-sleep.
    sleep_calls = []
    monkeypatch.setattr(open_meteo.time, "sleep", sleep_calls.append)
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        status=429,
        headers={"Retry-After": "30"},
    )
    responses.add(
        responses.GET,
        "https://api.open-meteo.com/v1/forecast",
        json={
            "hourly": {
                "time": ["2026-01-01T00:00"],
                "wind_speed_10m": [15.0],
                "rain": [0.0],
                "snowfall": [0.0],
            }
        },
        status=200,
    )
    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc)
    provider.get_forecast([(41.85, -87.65, eta)])

    assert sleep_calls == [open_meteo.MAX_RETRY_DELAY_S]


@responses.activate
def test_gives_up_after_max_retries_on_429(monkeypatch):
    monkeypatch.setattr(open_meteo.time, "sleep", lambda _seconds: None)
    for _ in range(open_meteo.MAX_RETRIES + 1):
        responses.add(responses.GET, "https://api.open-meteo.com/v1/forecast", status=429)

    provider = OpenMeteoWeatherProvider()
    eta = datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc)
    with pytest.raises(requests.HTTPError):
        provider.get_forecast([(41.85, -87.65, eta)])

    assert len(responses.calls) == open_meteo.MAX_RETRIES + 1
