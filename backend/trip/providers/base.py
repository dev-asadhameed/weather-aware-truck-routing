from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


class GeocodingError(Exception):
    """Raised when an address can't be resolved to a location."""


class RoutingError(Exception):
    """Raised when no drivable route exists between two points."""


@dataclass
class RouteGeometry:
    coordinates: list[tuple[float, float]]
    segment_distances_m: list[float]
    segment_durations_s: list[float]
    total_distance_miles: float
    total_duration_s: float


@dataclass
class WeatherReading:
    wind_mph: float
    rain_in_hr: float
    snow_in_hr: float


@dataclass
class GeocodeResult:
    lat: float
    lon: float
    country_code: str | None = None  # ISO 3166-1 alpha-2, e.g. "US"; None if unknown


class Geocoder(Protocol):
    def geocode(self, address: str) -> GeocodeResult: ...


class RouteProvider(Protocol):
    def get_routes(
        self, origin: tuple[float, float], destination: tuple[float, float]
    ) -> list[RouteGeometry]: ...


class WeatherProvider(Protocol):
    def get_forecast(self, points: list[tuple[float, float, datetime]]) -> list[WeatherReading]: ...
