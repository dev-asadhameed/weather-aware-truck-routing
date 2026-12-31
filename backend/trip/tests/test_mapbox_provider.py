import pytest
import responses

from trip.providers.base import GeocodingError
from trip.providers.mapbox import MapboxGeocoder, MapboxRouteProvider


@responses.activate
def test_geocode_returns_lat_lon():
    responses.add(
        responses.GET,
        "https://api.mapbox.com/geocoding/v5/mapbox.places/Chicago.json",
        json={"features": [{"center": [-87.65, 41.85]}]},  # Mapbox returns [lon, lat]
        status=200,
    )
    geocoder = MapboxGeocoder(api_token="test-token")
    lat, lon = geocoder.geocode("Chicago")
    assert (lat, lon) == (41.85, -87.65)


@responses.activate
def test_geocode_raises_geocoding_error_when_no_match():
    responses.add(
        responses.GET,
        "https://api.mapbox.com/geocoding/v5/mapbox.places/NotARealPlaceAnywhere.json",
        json={"features": []},
        status=200,
    )
    geocoder = MapboxGeocoder(api_token="test-token")
    with pytest.raises(GeocodingError):
        geocoder.geocode("NotARealPlaceAnywhere")


@responses.activate
def test_get_routes_parses_alternatives_and_annotations():
    responses.add(
        responses.GET,
        "https://api.mapbox.com/directions/v5/mapbox/driving/-87.65,41.85;-73.98,40.75",
        json={
            "routes": [
                {
                    "distance": 16093.4,
                    "duration": 600,
                    "geometry": {"coordinates": [[-87.65, 41.85], [-73.98, 40.75]]},
                    "legs": [{"annotation": {"distance": [16093.4], "duration": [600]}}],
                },
            ]
        },
        status=200,
    )
    provider = MapboxRouteProvider(api_token="test-token")
    routes = provider.get_routes((41.85, -87.65), (40.75, -73.98))
    assert len(routes) == 1
    assert routes[0].total_distance_miles == pytest.approx(10.0, abs=0.01)
    assert routes[0].segment_distances_m == [16093.4]
    assert routes[0].segment_durations_s == [600]
