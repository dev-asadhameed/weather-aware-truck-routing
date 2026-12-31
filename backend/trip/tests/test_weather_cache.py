from datetime import datetime, timezone

import pytest

from trip.providers.base import WeatherReading
from trip.providers.fakes import FakeWeatherProvider
from trip.weather_cache import get_weather_cached


@pytest.mark.django_db
def test_cache_avoids_duplicate_provider_calls_for_overlapping_points():
    fake = FakeWeatherProvider(WeatherReading(wind_mph=10, rain_in_hr=0, snow_in_hr=0))
    eta = datetime(2026, 1, 1, 12, 5, tzinfo=timezone.utc)
    points = [(41.85, -87.65, eta), (41.85, -87.65, eta)]  # identical point twice
    readings = get_weather_cached(points, fake, ttl_minutes=20)
    assert len(readings) == 2
    assert fake.call_count == 1  # second point served from the same batched/cached lookup

    second_call_readings = get_weather_cached(points, fake, ttl_minutes=20)
    assert fake.call_count == 1  # still cached, no new provider call
    assert second_call_readings[0].wind_mph == 10
