from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from rest_framework.test import APIClient

from trip.providers.base import GeocodeResult, RouteGeometry, WeatherReading
from trip.providers.fakes import FakeGeocoder, FakeRouteProvider, FakeWeatherProvider


def _valid_body():
    return {
        "origin": "Chicago, IL",
        "destination": "Denver, CO",
        "departure_time": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "load_weight_lbs": 20000,
        "interval_miles": 25,
    }


@pytest.mark.django_db
@patch("trip.views.get_weather_provider")
@patch("trip.views.get_route_provider")
@patch("trip.views.get_geocoder")
def test_search_returns_ranked_routes_for_one_route(mock_geocoder, mock_routes, mock_weather):
    mock_geocoder.return_value = FakeGeocoder(
        {"Chicago, IL": (41.85, -87.65), "Denver, CO": (39.74, -104.99)}
    )
    mock_routes.return_value = FakeRouteProvider(
        [
            RouteGeometry(
                coordinates=[(41.85, -87.65), (39.74, -104.99)],
                segment_distances_m=[1600000.0],
                segment_durations_s=[57600.0],
                total_distance_miles=994.2,
                total_duration_s=57600.0,
            )
        ]
    )
    mock_weather.return_value = FakeWeatherProvider(
        WeatherReading(wind_mph=10, rain_in_hr=0, snow_in_hr=0)
    )

    response = APIClient().post("/api/search/", data=_valid_body(), format="json")

    assert response.status_code == 200
    body = response.json()
    assert len(body["routes"]) == 1
    assert body["routes"][0]["recommended"] is True


@pytest.mark.django_db
@patch("trip.views.get_weather_provider")
@patch("trip.views.get_route_provider")
@patch("trip.views.get_geocoder")
def test_search_returns_exactly_one_recommended_route_among_several(
    mock_geocoder, mock_routes, mock_weather
):
    mock_geocoder.return_value = FakeGeocoder(
        {"Chicago, IL": (41.85, -87.65), "Denver, CO": (39.74, -104.99)}
    )
    # Two alternative routes, same geometry -- only the weather differs by
    # which segment of the fan-out it lands on, but what matters here is that
    # the view can rank N>1 routes and serialize exactly one as recommended.
    route = RouteGeometry(
        coordinates=[(41.85, -87.65), (39.74, -104.99)],
        segment_distances_m=[1600000.0],
        segment_durations_s=[57600.0],
        total_distance_miles=994.2,
        total_duration_s=57600.0,
    )
    mock_routes.return_value = FakeRouteProvider([route, route])
    mock_weather.return_value = FakeWeatherProvider(
        WeatherReading(wind_mph=10, rain_in_hr=0, snow_in_hr=0)
    )

    response = APIClient().post("/api/search/", data=_valid_body(), format="json")

    assert response.status_code == 200
    routes = response.json()["routes"]
    assert len(routes) == 2
    assert sum(1 for r in routes if r["recommended"]) == 1


@pytest.mark.django_db
@patch("trip.views.get_weather_provider")
@patch("trip.views.get_route_provider")
@patch("trip.views.get_geocoder")
def test_search_rejects_origin_equal_to_destination(mock_geocoder, mock_routes, mock_weather):
    mock_geocoder.return_value = FakeGeocoder({"Same City": (41.85, -87.65)})
    # These should never be called -- if the too-close check regresses and this
    # test falls through to them, a FakeRouteProvider/FakeWeatherProvider fails
    # loudly instead of a real Mapbox/Open-Meteo call happening in CI.
    mock_routes.return_value = FakeRouteProvider([])
    mock_weather.return_value = FakeWeatherProvider(
        WeatherReading(wind_mph=0, rain_in_hr=0, snow_in_hr=0)
    )
    body = _valid_body()
    body["origin"] = body["destination"] = "Same City"
    response = APIClient().post("/api/search/", data=body, format="json")
    assert response.status_code == 400


def test_search_rejects_invalid_payload():
    response = APIClient().post("/api/search/", data={"origin": "x"}, format="json")
    assert response.status_code == 400


@pytest.mark.django_db
@patch("trip.views.get_geocoder")
def test_search_returns_400_when_origin_cannot_be_geocoded(mock_geocoder):
    mock_geocoder.return_value = FakeGeocoder({"Denver, CO": (39.74, -104.99)})
    response = APIClient().post("/api/search/", data=_valid_body(), format="json")
    assert response.status_code == 400
    assert "origin" in response.json()["errors"]


@pytest.mark.django_db
@patch("trip.views.get_route_provider")
@patch("trip.views.get_geocoder")
def test_search_returns_400_when_no_route_exists(mock_geocoder, mock_routes):
    mock_geocoder.return_value = FakeGeocoder(
        {"Chicago, IL": (41.85, -87.65), "Denver, CO": (39.74, -104.99)}
    )
    mock_routes.return_value = FakeRouteProvider([])  # Mapbox's NoRoute case
    response = APIClient().post("/api/search/", data=_valid_body(), format="json")
    assert response.status_code == 400
    assert "destination" in response.json()["errors"]


@pytest.mark.django_db
@patch("trip.views.get_weather_provider")
@patch("trip.views.get_route_provider")
@patch("trip.views.get_geocoder")
def test_search_rejects_cross_country_trip(mock_geocoder, mock_routes, mock_weather):
    mock_geocoder.return_value = FakeGeocoder(
        {
            "Chicago, IL": GeocodeResult(lat=41.85, lon=-87.65, country_code="US"),
            "Toronto, ON": GeocodeResult(lat=43.65, lon=-79.38, country_code="CA"),
        }
    )
    # A real, non-empty route + weather fake: if the country check were absent
    # or bypassed, this request would otherwise fully succeed (200), so a 400
    # here can only come from the country check itself -- not from the
    # no-route-found guard or any other 400 path in the view.
    mock_routes.return_value = FakeRouteProvider(
        [
            RouteGeometry(
                coordinates=[(41.85, -87.65), (43.65, -79.38)],
                segment_distances_m=[1_000_000.0],
                segment_durations_s=[36000.0],
                total_distance_miles=621.4,
                total_duration_s=36000.0,
            )
        ]
    )
    mock_weather.return_value = FakeWeatherProvider(
        WeatherReading(wind_mph=10, rain_in_hr=0, snow_in_hr=0)
    )
    body = _valid_body()
    body["destination"] = "Toronto, ON"

    response = APIClient().post("/api/search/", data=body, format="json")

    assert response.status_code == 400
    assert "destination" in response.json()["errors"]


@pytest.mark.django_db
@patch("trip.views.get_weather_provider")
@patch("trip.views.get_route_provider")
@patch("trip.views.get_geocoder")
def test_search_allows_same_country_trip(mock_geocoder, mock_routes, mock_weather):
    mock_geocoder.return_value = FakeGeocoder(
        {
            "Chicago, IL": GeocodeResult(lat=41.85, lon=-87.65, country_code="US"),
            "Denver, CO": GeocodeResult(lat=39.74, lon=-104.99, country_code="US"),
        }
    )
    mock_routes.return_value = FakeRouteProvider(
        [
            RouteGeometry(
                coordinates=[(41.85, -87.65), (39.74, -104.99)],
                segment_distances_m=[1600000.0],
                segment_durations_s=[57600.0],
                total_distance_miles=994.2,
                total_duration_s=57600.0,
            )
        ]
    )
    mock_weather.return_value = FakeWeatherProvider(
        WeatherReading(wind_mph=10, rain_in_hr=0, snow_in_hr=0)
    )

    response = APIClient().post("/api/search/", data=_valid_body(), format="json")

    assert response.status_code == 200


@pytest.mark.django_db
@patch("trip.views.get_geocoder")
def test_search_returns_502_on_upstream_failure(mock_geocoder):
    class ExplodingGeocoder:
        def geocode(self, address):
            import requests

            raise requests.ConnectionError("upstream is down")

    mock_geocoder.return_value = ExplodingGeocoder()
    response = APIClient().post("/api/search/", data=_valid_body(), format="json")
    assert response.status_code == 502
