from datetime import datetime

from trip.providers.base import GeocodeResult, GeocodingError, RouteGeometry, WeatherReading


class FakeGeocoder:
    def __init__(self, fixed: dict[str, tuple[float, float] | GeocodeResult]):
        self.fixed = fixed

    def geocode(self, address: str) -> GeocodeResult:
        if address not in self.fixed:
            raise GeocodingError(f"Could not find a location for '{address}'")
        value = self.fixed[address]
        if isinstance(value, GeocodeResult):
            return value
        lat, lon = value
        return GeocodeResult(lat=lat, lon=lon, country_code=None)


class FakeRouteProvider:
    def __init__(self, routes: list[RouteGeometry]):
        self.routes = routes

    def get_routes(
        self, origin: tuple[float, float], destination: tuple[float, float]
    ) -> list[RouteGeometry]:
        return self.routes


class FakeWeatherProvider:
    def __init__(self, reading: WeatherReading | list[WeatherReading]):
        self.reading = reading
        self.call_count = 0

    def get_forecast(self, points: list[tuple[float, float, datetime]]) -> list[WeatherReading]:
        self.call_count += 1
        if isinstance(self.reading, list):
            return [self.reading[i % len(self.reading)] for i in range(len(points))]
        return [self.reading for _ in points]
