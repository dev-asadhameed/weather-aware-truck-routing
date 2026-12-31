import time
from datetime import datetime, timezone

import requests

from trip.providers.base import WeatherReading

REQUEST_TIMEOUT_S = 10
MM_PER_INCH = 25.4
CM_PER_INCH = 2.54
LOCATION_CHUNK_SIZE = 100
MAX_RETRIES = 2
RETRY_BACKOFF_BASE_S = 1.0
MAX_RETRY_DELAY_S = 5.0


class OpenMeteoWeatherProvider:
    def get_forecast(self, points: list[tuple[float, float, datetime]]) -> list[WeatherReading]:
        rounded_points = [(round(lat, 2), round(lon, 2)) for lat, lon, _ in points]
        unique_locations = list(dict.fromkeys(rounded_points))

        hourly_by_location = {}
        for start in range(0, len(unique_locations), LOCATION_CHUNK_SIZE):
            chunk = unique_locations[start : start + LOCATION_CHUNK_SIZE]
            response = self._get_with_retry(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": ",".join(str(lat) for lat, _ in chunk),
                    "longitude": ",".join(str(lon) for _, lon in chunk),
                    "hourly": "wind_speed_10m,rain,snowfall",
                    "wind_speed_unit": "mph",
                    "forecast_days": 16,
                },
            )
            data = response.json()
            location_payloads = data if isinstance(data, list) else [data]
            hourly_by_location.update(
                (location, payload["hourly"]) for location, payload in zip(chunk, location_payloads)
            )

        readings = []
        for (lat, lon, eta), rounded_location in zip(points, rounded_points):
            hourly = hourly_by_location[rounded_location]
            index = self._hour_index(hourly["time"], eta)
            readings.append(
                WeatherReading(
                    wind_mph=hourly["wind_speed_10m"][index],
                    rain_in_hr=hourly["rain"][index] / MM_PER_INCH,
                    snow_in_hr=hourly["snowfall"][index] / CM_PER_INCH,
                )
            )
        return readings

    @staticmethod
    def _get_with_retry(url: str, params: dict) -> requests.Response:
        # Render's free tier shares outbound IPs across tenants, so
        # Open-Meteo's per-IP rate limit (unauthenticated requests) can trip
        # from someone else's traffic, not just ours. A bounded retry
        # absorbs that transient 429 instead of failing the whole search.
        for attempt in range(MAX_RETRIES + 1):
            response = requests.get(url, params=params, timeout=REQUEST_TIMEOUT_S)
            if response.status_code != 429 or attempt == MAX_RETRIES:
                response.raise_for_status()
                return response
            retry_after = response.headers.get("Retry-After")
            delay = float(retry_after) if retry_after else RETRY_BACKOFF_BASE_S * (2**attempt)
            # Cap regardless of source (our own backoff or a server-supplied
            # Retry-After) so a slow retry can never outlast gunicorn's
            # request timeout and turn a clean 502 into a killed worker.
            time.sleep(min(delay, MAX_RETRY_DELAY_S))
        raise AssertionError("unreachable")  # pragma: no cover

    @staticmethod
    def _hour_index(times: list[str], eta: datetime) -> int:
        bucket = eta.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
        bucket_str = bucket.strftime("%Y-%m-%dT%H:%M")
        if bucket_str in times:
            return times.index(bucket_str)
        # ETA falls outside the forecast window (e.g. a long trip departing
        # near the edge of the allowed departure range) -- clamp to the
        # nearest available hour rather than failing the whole search.
        if bucket_str < times[0]:
            return 0
        return len(times) - 1
