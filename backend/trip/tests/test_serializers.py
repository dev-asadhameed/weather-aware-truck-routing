from datetime import datetime, timedelta, timezone

from trip.serializers import TripSearchRequestSerializer


def _valid_payload(**overrides):
    payload = {
        "origin": "Chicago, IL",
        "destination": "Denver, CO",
        "departure_time": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "load_weight_lbs": 20000,
        "interval_miles": 25,
    }
    payload.update(overrides)
    return payload


def test_valid_payload_is_valid():
    serializer = TripSearchRequestSerializer(data=_valid_payload())
    assert serializer.is_valid(), serializer.errors


def test_rejects_zero_load_weight():
    serializer = TripSearchRequestSerializer(data=_valid_payload(load_weight_lbs=0))
    assert not serializer.is_valid()
    assert "load_weight_lbs" in serializer.errors


def test_rejects_past_departure_time():
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    serializer = TripSearchRequestSerializer(data=_valid_payload(departure_time=past))
    assert not serializer.is_valid()
    assert "departure_time" in serializer.errors


def test_rejects_invalid_interval():
    serializer = TripSearchRequestSerializer(data=_valid_payload(interval_miles=17))
    assert not serializer.is_valid()
    assert "interval_miles" in serializer.errors
