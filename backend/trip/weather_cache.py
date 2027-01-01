from datetime import datetime, timedelta, timezone

from django.db.models import Q
from django.utils import timezone as django_timezone

from trip.models import WeatherCache
from trip.providers.base import WeatherProvider, WeatherReading


def _cache_key(lat: float, lon: float, eta: datetime) -> tuple[float, float, datetime]:
    bucket = eta.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return (round(lat, 2), round(lon, 2), bucket)


def get_weather_cached(
    points: list[tuple[float, float, datetime]],
    weather_provider: WeatherProvider,
    ttl_minutes: int = 20,
) -> list[WeatherReading]:
    keys = [_cache_key(lat, lon, eta) for lat, lon, eta in points]
    unique_keys = list(dict.fromkeys(keys))

    existing: dict[tuple, WeatherCache] = {}
    if unique_keys:
        query = Q()
        for lat, lon, hour in unique_keys:
            query |= Q(lat_rounded=lat, lon_rounded=lon, forecast_hour=hour)
        for row in WeatherCache.objects.filter(query):
            existing[(row.lat_rounded, row.lon_rounded, row.forecast_hour)] = row

    cutoff = django_timezone.now() - timedelta(minutes=ttl_minutes)
    fresh = {key: row for key, row in existing.items() if row.fetched_at >= cutoff}

    missing_keys = [key for key in unique_keys if key not in fresh]
    if missing_keys:
        key_to_point: dict[tuple, tuple[float, float, datetime]] = {}
        for point, key in zip(points, keys):
            key_to_point.setdefault(key, point)
        missing_points = [key_to_point[key] for key in missing_keys]

        fetched_readings = weather_provider.get_forecast(missing_points)
        for key, reading in zip(missing_keys, fetched_readings):
            lat, lon, hour = key
            row, _ = WeatherCache.objects.update_or_create(
                lat_rounded=lat,
                lon_rounded=lon,
                forecast_hour=hour,
                defaults={
                    "wind_mph": reading.wind_mph,
                    "rain_in_hr": reading.rain_in_hr,
                    "snow_in_hr": reading.snow_in_hr,
                },
            )
            fresh[key] = row

    return [
        WeatherReading(
            wind_mph=fresh[key].wind_mph,
            rain_in_hr=fresh[key].rain_in_hr,
            snow_in_hr=fresh[key].snow_in_hr,
        )
        for key in keys
    ]
