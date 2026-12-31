import { useState } from "react";

import type { TripSearchRequest } from "../api/types";
import { validateTripInput, type TripFormErrors } from "../lib/tripValidation";

interface TripFormProps {
  onSubmit: (request: TripSearchRequest) => void;
  submitting?: boolean;
}

export function TripForm({ onSubmit, submitting = false }: TripFormProps) {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departureTime, setDepartureTime] = useState("");
  const [loadWeightLbs, setLoadWeightLbs] = useState(20000);
  const [intervalMiles, setIntervalMiles] = useState<10 | 25 | 50>(25);
  const [errors, setErrors] = useState<TripFormErrors>({});

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    const input: Partial<TripSearchRequest> = {
      origin,
      destination,
      departure_time: departureTime ? new Date(departureTime).toISOString() : undefined,
      load_weight_lbs: loadWeightLbs,
      interval_miles: intervalMiles,
    };

    const validationErrors = validateTripInput(input);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length === 0) {
      onSubmit(input as TripSearchRequest);
    }
  };

  return (
    <form className="trip-form" onSubmit={handleSubmit}>
      <div className="trip-form-grid">
        <div className="field">
          <label htmlFor="trip-origin">Origin</label>
          <input
            id="trip-origin"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="Chicago, IL"
          />
          {errors.origin && (
            <span className="field-error" role="alert">
              {errors.origin}
            </span>
          )}
        </div>

        <div className="field">
          <label htmlFor="trip-destination">Destination</label>
          <input
            id="trip-destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Denver, CO"
          />
          {errors.destination && (
            <span className="field-error" role="alert">
              {errors.destination}
            </span>
          )}
        </div>

        <div className="field">
          <label htmlFor="trip-departure">Departure time</label>
          <input
            id="trip-departure"
            type="datetime-local"
            value={departureTime}
            onChange={(e) => setDepartureTime(e.target.value)}
          />
          {errors.departure_time && (
            <span className="field-error" role="alert">
              {errors.departure_time}
            </span>
          )}
        </div>

        <div className="field">
          <label htmlFor="trip-load-weight">Load weight (lbs)</label>
          <input
            id="trip-load-weight"
            type="number"
            value={loadWeightLbs}
            onChange={(e) => setLoadWeightLbs(Number(e.target.value))}
          />
          {errors.load_weight_lbs && (
            <span className="field-error" role="alert">
              {errors.load_weight_lbs}
            </span>
          )}
        </div>

        <div className="field">
          <label htmlFor="trip-interval">Checkpoint interval (miles)</label>
          <select
            id="trip-interval"
            value={intervalMiles}
            onChange={(e) => setIntervalMiles(Number(e.target.value) as 10 | 25 | 50)}
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
          {errors.interval_miles && (
            <span className="field-error" role="alert">
              {errors.interval_miles}
            </span>
          )}
        </div>
      </div>

      <div className="trip-form-actions">
        <button type="submit" disabled={submitting}>
          {submitting ? "Finding routes…" : "Find routes"}
        </button>
      </div>
    </form>
  );
}
