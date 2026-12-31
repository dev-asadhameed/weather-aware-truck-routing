import type { TripSearchRequest } from "../api/types";

export interface TripFormErrors {
  origin?: string;
  destination?: string;
  departure_time?: string;
  load_weight_lbs?: string;
  interval_miles?: string;
}

const MAX_LOAD_WEIGHT_LBS = 200000;
const MAX_DEPARTURE_DAYS_OUT = 14;
const VALID_INTERVALS = [10, 25, 50];

export function validateTripInput(input: Partial<TripSearchRequest>): TripFormErrors {
  const errors: TripFormErrors = {};

  if (!input.origin || !input.origin.trim()) {
    errors.origin = "Origin is required";
  }

  if (!input.destination || !input.destination.trim()) {
    errors.destination = "Destination is required";
  }

  if (!input.load_weight_lbs || input.load_weight_lbs <= 0) {
    errors.load_weight_lbs = "Load weight must be greater than zero";
  } else if (input.load_weight_lbs > MAX_LOAD_WEIGHT_LBS) {
    errors.load_weight_lbs = `Load weight must be at most ${MAX_LOAD_WEIGHT_LBS.toLocaleString()} lbs`;
  }

  if (!input.departure_time) {
    errors.departure_time = "Departure time is required";
  } else {
    const parsed = new Date(input.departure_time);
    const maxDeparture = Date.now() + MAX_DEPARTURE_DAYS_OUT * 24 * 60 * 60 * 1000;
    if (Number.isNaN(parsed.getTime())) {
      errors.departure_time = "Departure time must be a valid date";
    } else if (parsed.getTime() <= Date.now()) {
      errors.departure_time = "Departure time must be in the future";
    } else if (parsed.getTime() > maxDeparture) {
      errors.departure_time = `Departure time must be within ${MAX_DEPARTURE_DAYS_OUT} days`;
    }
  }

  if (input.interval_miles !== undefined && !VALID_INTERVALS.includes(input.interval_miles)) {
    errors.interval_miles = "Checkpoint interval must be 10, 25, or 50 miles";
  }

  return errors;
}
