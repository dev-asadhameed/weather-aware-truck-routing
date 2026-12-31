from dataclasses import dataclass
from datetime import datetime, timedelta

METERS_PER_MILE = 1609.34


@dataclass
class Checkpoint:
    sequence: int
    distance_miles: float
    lat: float
    lon: float
    eta: datetime
    segment_miles: float


def generate_checkpoints(
    coordinates: list[tuple[float, float]],
    segment_distances_m: list[float],
    segment_durations_s: list[float],
    departure_time: datetime,
    interval_miles: float,
) -> list[Checkpoint]:
    cumulative_distance_miles = [0.0]
    cumulative_duration_s = [0.0]
    for dist_m, dur_s in zip(segment_distances_m, segment_durations_s):
        cumulative_distance_miles.append(cumulative_distance_miles[-1] + dist_m / METERS_PER_MILE)
        cumulative_duration_s.append(cumulative_duration_s[-1] + dur_s)

    total_distance_miles = cumulative_distance_miles[-1]

    targets = []
    target = interval_miles
    while target < total_distance_miles:
        targets.append(target)
        target += interval_miles
    targets.append(total_distance_miles)

    checkpoints: list[Checkpoint] = []
    previous_distance = 0.0
    for sequence, target_distance in enumerate(targets):
        lat, lon, duration_s = _interpolate(
            target_distance, cumulative_distance_miles, cumulative_duration_s, coordinates
        )
        checkpoints.append(
            Checkpoint(
                sequence=sequence,
                distance_miles=target_distance,
                lat=lat,
                lon=lon,
                eta=departure_time + timedelta(seconds=duration_s),
                segment_miles=target_distance - previous_distance,
            )
        )
        previous_distance = target_distance

    return checkpoints


def _interpolate(
    target_distance: float,
    cumulative_distance_miles: list[float],
    cumulative_duration_s: list[float],
    coordinates: list[tuple[float, float]],
) -> tuple[float, float, float]:
    for i in range(len(cumulative_distance_miles) - 1):
        start_dist, end_dist = cumulative_distance_miles[i], cumulative_distance_miles[i + 1]
        if target_distance <= end_dist or i == len(cumulative_distance_miles) - 2:
            segment_span = end_dist - start_dist
            fraction = 0.0 if segment_span == 0 else (target_distance - start_dist) / segment_span
            fraction = min(max(fraction, 0.0), 1.0)

            start_lat, start_lon = coordinates[i]
            end_lat, end_lon = coordinates[i + 1]
            lat = start_lat + fraction * (end_lat - start_lat)
            lon = start_lon + fraction * (end_lon - start_lon)

            start_dur, end_dur = cumulative_duration_s[i], cumulative_duration_s[i + 1]
            duration_s = start_dur + fraction * (end_dur - start_dur)

            return lat, lon, duration_s

    raise ValueError("target_distance exceeds route bounds")
