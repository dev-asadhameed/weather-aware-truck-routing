from django.conf import settings

from trip.providers.base import Geocoder, RouteProvider, WeatherProvider
from trip.providers.mapbox import MapboxGeocoder, MapboxRouteProvider
from trip.providers.open_meteo import OpenMeteoWeatherProvider


def get_geocoder() -> Geocoder:
    return MapboxGeocoder(api_token=settings.MAPBOX_API_TOKEN)


def get_route_provider() -> RouteProvider:
    return MapboxRouteProvider(api_token=settings.MAPBOX_API_TOKEN)


def get_weather_provider() -> WeatherProvider:
    return OpenMeteoWeatherProvider(api_key=settings.OPEN_METEO_API_KEY or None)
