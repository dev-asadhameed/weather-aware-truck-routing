import { useState } from "react";

import type { TripSearchRequest } from "../api/types";
import { validateTripInput, type TripFormErrors } from "../lib/tripValidation";

interface TripFormProps {
  onSubmit: (request: TripSearchRequest) => void;
}

export function TripForm({ onSubmit }: TripFormProps) {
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
    <form onSubmit={handleSubmit}>
      <label>
        Origin
        <input value={origin} onChange={(e) => setOrigin(e.target.value)} />
        {errors.origin && <span role="alert">{errors.origin}</span>}
      </label>

      <label>
        Destination
        <input value={destination} onChange={(e) => setDestination(e.target.value)} />
        {errors.destination && <span role="alert">{errors.destination}</span>}
      </label>

      <label>
        Departure time
        <input
          type="datetime-local"
          value={departureTime}
          onChange={(e) => setDepartureTime(e.target.value)}
        />
        {errors.departure_time && <span role="alert">{errors.departure_time}</span>}
      </label>

      <label>
        Load weight (lbs)
        <input
          type="number"
          value={loadWeightLbs}
          onChange={(e) => setLoadWeightLbs(Number(e.target.value))}
        />
        {errors.load_weight_lbs && <span role="alert">{errors.load_weight_lbs}</span>}
      </label>

      <label>
        Checkpoint interval (miles)
        <select
          value={intervalMiles}
          onChange={(e) => setIntervalMiles(Number(e.target.value) as 10 | 25 | 50)}
        >
          <option value={10}>10</option>
          <option value={25}>25</option>
          <option value={50}>50</option>
        </select>
      </label>

      <button type="submit">Find routes</button>
    </form>
  );
}
