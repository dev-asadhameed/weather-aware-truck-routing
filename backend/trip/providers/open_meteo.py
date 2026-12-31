from datetime import datetime, timezone

import requests

from trip.providers.base import WeatherReading

REQUEST_TIMEOUT_S = 10
MM_PER_INCH = 25.4
CM_PER_INCH = 2.54


class OpenMeteoWeatherProvider:
    def get_forecast(self, points: list[tuple[float, float, datetime]]) -> list[WeatherReading]:
        rounded_points = [(round(lat, 2), round(lon, 2)) for lat, lon, _ in points]
        unique_locations = list(dict.fromkeys(rounded_points))

        response = requests.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": ",".join(str(lat) for lat, _ in unique_locations),
                "longitude": ",".join(str(lon) for _, lon in unique_locations),
                "hourly": "wind_speed_10m,rain,snowfall",
                "wind_speed_unit": "mph",
                "forecast_days": 16,
            },
            timeout=REQUEST_TIMEOUT_S,
        )
        response.raise_for_status()
        data = response.json()
        location_payloads = data if isinstance(data, list) else [data]

        hourly_by_location = {
            location: payload["hourly"]
            for location, payload in zip(unique_locations, location_payloads)
        }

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
    def _hour_index(times: list[str], eta: datetime) -> int:
        bucket = eta.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
        bucket_str = bucket.strftime("%Y-%m-%dT%H:%M")
        return times.index(bucket_str)
