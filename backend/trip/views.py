import logging
import math

import requests
from rest_framework.response import Response
from rest_framework.views import APIView

from trip.checkpoints import generate_checkpoints
from trip.providers.base import GeocodingError
from trip.providers_factory import get_geocoder, get_route_provider, get_weather_provider
from trip.recommendation import ClassifiedCheckpoint, rank_routes, summarize_route
from trip.risk import classify_risk
from trip.serializers import RouteSummarySerializer, TripSearchRequestSerializer
from trip.weather_cache import get_weather_cached

logger = logging.getLogger(__name__)

MINIMUM_TRIP_MILES = 1.0
EARTH_RADIUS_MILES = 3958.8


class HealthView(APIView):
    def get(self, request):
        return Response({"status": "ok"})


def _haversine_miles(point_a: tuple[float, float], point_b: tuple[float, float]) -> float:
    lat1, lon1 = map(math.radians, point_a)
    lat2, lon2 = map(math.radians, point_b)
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return EARTH_RADIUS_MILES * 2 * math.asin(math.sqrt(a))


class SearchView(APIView):
    throttle_scope = "search"

    def post(self, request):
        request_serializer = TripSearchRequestSerializer(data=request.data)
        if not request_serializer.is_valid():
            return Response({"errors": request_serializer.errors}, status=400)

        data = request_serializer.validated_data

        try:
            geocoder = get_geocoder()
            try:
                origin = geocoder.geocode(data["origin"])
            except GeocodingError:
                return Response(
                    {"errors": {"origin": f"Could not find '{data['origin']}'"}}, status=400
                )
            try:
                destination = geocoder.geocode(data["destination"])
            except GeocodingError:
                return Response(
                    {"errors": {"destination": f"Could not find '{data['destination']}'"}},
                    status=400,
                )

            if (
                origin.country_code
                and destination.country_code
                and origin.country_code != destination.country_code
            ):
                return Response(
                    {
                        "errors": {
                            "destination": "Destination must be in the same country as origin"
                        }
                    },
                    status=400,
                )

            origin_point = (origin.lat, origin.lon)
            destination_point = (destination.lat, destination.lon)

            if _haversine_miles(origin_point, destination_point) < MINIMUM_TRIP_MILES:
                return Response(
                    {"errors": {"origin": "origin and destination are too close together"}},
                    status=400,
                )

            route_geometries = get_route_provider().get_routes(origin_point, destination_point)
        except requests.RequestException:
            logger.exception("Routing/geocoding provider request failed")
            return Response(
                {"errors": {"detail": "A routing/geocoding service is temporarily unavailable"}},
                status=502,
            )

        if not route_geometries:
            return Response(
                {"errors": {"destination": "No drivable route was found between these locations"}},
                status=400,
            )

        routes_checkpoints = [
            generate_checkpoints(
                route.coordinates,
                route.segment_distances_m,
                route.segment_durations_s,
                data["departure_time"],
                data["interval_miles"],
            )
            for route in route_geometries
        ]

        all_checkpoints = [cp for checkpoints in routes_checkpoints for cp in checkpoints]
        weather_points = [(cp.lat, cp.lon, cp.eta) for cp in all_checkpoints]
        try:
            readings = get_weather_cached(weather_points, get_weather_provider())
        except requests.RequestException:
            logger.exception("Weather provider request failed")
            return Response(
                {"errors": {"detail": "The weather service is temporarily unavailable"}},
                status=502,
            )
        readings_by_checkpoint = dict(zip((id(cp) for cp in all_checkpoints), readings))

        summaries = []
        for route, checkpoints in zip(route_geometries, routes_checkpoints):
            classified = [
                ClassifiedCheckpoint(
                    sequence=cp.sequence,
                    distance_miles=cp.distance_miles,
                    lat=cp.lat,
                    lon=cp.lon,
                    eta=cp.eta,
                    segment_miles=cp.segment_miles,
                    risk=classify_risk(
                        readings_by_checkpoint[id(cp)].wind_mph,
                        readings_by_checkpoint[id(cp)].rain_in_hr,
                        readings_by_checkpoint[id(cp)].snow_in_hr,
                        data["load_weight_lbs"],
                    ),
                    wind_mph=readings_by_checkpoint[id(cp)].wind_mph,
                    rain_in_hr=readings_by_checkpoint[id(cp)].rain_in_hr,
                    snow_in_hr=readings_by_checkpoint[id(cp)].snow_in_hr,
                )
                for cp in checkpoints
            ]
            summaries.append(
                summarize_route(
                    route_id=str(len(summaries)),
                    checkpoints=classified,
                    route_geometry=route.coordinates,
                    total_distance_miles=route.total_distance_miles,
                    total_duration_s=route.total_duration_s,
                )
            )

        ranked = rank_routes(summaries)
        response_serializer = RouteSummarySerializer(ranked, many=True)
        return Response({"routes": response_serializer.data})
