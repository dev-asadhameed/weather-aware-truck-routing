from urllib.parse import quote

import requests

from trip.providers.base import GeocodeResult, GeocodingError, RouteGeometry

REQUEST_TIMEOUT_S = 10
METERS_PER_MILE = 1609.34


class MapboxGeocoder:
    def __init__(self, api_token: str):
        self.api_token = api_token

    def geocode(self, address: str) -> GeocodeResult:
        url = f"https://api.mapbox.com/geocoding/v5/mapbox.places/{quote(address)}.json"
        response = requests.get(
            url, params={"access_token": self.api_token}, timeout=REQUEST_TIMEOUT_S
        )
        response.raise_for_status()
        features = response.json()["features"]
        if not features:
            raise GeocodingError(f"Could not find a location for '{address}'")
        feature = features[0]
        lon, lat = feature["center"]
        return GeocodeResult(lat=lat, lon=lon, country_code=self._extract_country_code(feature))

    @staticmethod
    def _extract_country_code(feature: dict) -> str | None:
        for entry in feature.get("context", []):
            if entry.get("id", "").startswith("country.") and "short_code" in entry:
                return entry["short_code"].upper()
        return None


class MapboxRouteProvider:
    def __init__(self, api_token: str):
        self.api_token = api_token

    def get_routes(
        self, origin: tuple[float, float], destination: tuple[float, float]
    ) -> list[RouteGeometry]:
        origin_lat, origin_lon = origin
        dest_lat, dest_lon = destination
        coordinates_path = f"{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
        url = f"https://api.mapbox.com/directions/v5/mapbox/driving/{coordinates_path}"
        response = requests.get(
            url,
            params={
                "alternatives": "true",
                "geometries": "geojson",
                "overview": "full",
                "annotations": "distance,duration",
                "access_token": self.api_token,
            },
            timeout=REQUEST_TIMEOUT_S,
        )
        response.raise_for_status()
        return [self._parse_route(route) for route in response.json()["routes"]]

    def _parse_route(self, route: dict) -> RouteGeometry:
        coordinates = [(lat, lon) for lon, lat in route["geometry"]["coordinates"]]

        segment_distances_m: list[float] = []
        segment_durations_s: list[float] = []
        for leg in route["legs"]:
            segment_distances_m.extend(leg["annotation"]["distance"])
            segment_durations_s.extend(leg["annotation"]["duration"])

        return RouteGeometry(
            coordinates=coordinates,
            segment_distances_m=segment_distances_m,
            segment_durations_s=segment_durations_s,
            total_distance_miles=route["distance"] / METERS_PER_MILE,
            total_duration_s=route["duration"],
        )
