import type { TripSearchRequest } from "../api/types";

export interface TripFormErrors {
  origin?: string;
  destination?: string;
  departure_time?: string;
  load_weight_lbs?: string;
}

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
  }

  if (!input.departure_time) {
    errors.departure_time = "Departure time is required";
  } else {
    const parsed = new Date(input.departure_time);
    if (Number.isNaN(parsed.getTime())) {
      errors.departure_time = "Departure time must be a valid date";
    } else if (parsed.getTime() <= Date.now()) {
      errors.departure_time = "Departure time must be in the future";
    }
  }

  return errors;
}
