from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers


class TripSearchRequestSerializer(serializers.Serializer):
    origin = serializers.CharField()
    destination = serializers.CharField()
    departure_time = serializers.DateTimeField()
    load_weight_lbs = serializers.FloatField(min_value=1, max_value=200000)
    interval_miles = serializers.ChoiceField(choices=[10, 25, 50])

    def validate_departure_time(self, value):
        now = timezone.now()
        if value <= now:
            raise serializers.ValidationError("departure_time must be in the future")
        if value > now + timedelta(days=14):
            raise serializers.ValidationError("departure_time is too far in the future")
        return value


class CheckpointSerializer(serializers.Serializer):
    sequence = serializers.IntegerField()
    distance_miles = serializers.FloatField()
    lat = serializers.FloatField()
    lon = serializers.FloatField()
    eta = serializers.DateTimeField()
    segment_miles = serializers.FloatField()
    risk = serializers.CharField()
    wind_mph = serializers.FloatField()
    rain_in_hr = serializers.FloatField()
    snow_in_hr = serializers.FloatField()


class RouteSummarySerializer(serializers.Serializer):
    route_id = serializers.CharField()
    checkpoints = CheckpointSerializer(many=True)
    route_geometry = serializers.ListField(
        child=serializers.ListField(child=serializers.FloatField())
    )
    total_distance_miles = serializers.FloatField()
    total_duration_s = serializers.FloatField()
    severe_miles = serializers.FloatField()
    high_miles = serializers.FloatField()
    avg_risk_score = serializers.FloatField()
    recommended = serializers.BooleanField()
    caution = serializers.BooleanField()
