import { useState } from "react";

import type { TripSearchRequest } from "../api/types";
import { validateTripInput, type TripFormErrors } from "../lib/tripValidation";
import { Button } from "./common/Button";
import { CityAutocompleteInput } from "./common/CityAutocompleteInput";
import { FormField } from "./common/FormField";

interface TripFormProps {
  onSubmit: (request: TripSearchRequest) => void;
  submitting?: boolean;
}

export function TripForm({ onSubmit, submitting = false }: TripFormProps) {
  const [origin, setOrigin] = useState("");
  const [originCountry, setOriginCountry] = useState<string | null>(null);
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
        <FormField id="trip-origin" label="Origin" error={errors.origin}>
          <CityAutocompleteInput
            id="trip-origin"
            value={origin}
            onChange={(value) => {
              setOrigin(value);
              setOriginCountry(null);
            }}
            onSelect={(suggestion) => setOriginCountry(suggestion.countryCode)}
            placeholder="Chicago, IL"
          />
        </FormField>

        <FormField id="trip-destination" label="Destination" error={errors.destination}>
          <CityAutocompleteInput
            id="trip-destination"
            value={destination}
            onChange={setDestination}
            onSelect={() => {}}
            countryFilter={originCountry}
            placeholder="Denver, CO"
          />
        </FormField>

        <FormField id="trip-departure" label="Departure time" error={errors.departure_time}>
          <input
            id="trip-departure"
            type="datetime-local"
            value={departureTime}
            onChange={(e) => setDepartureTime(e.target.value)}
          />
        </FormField>

        <FormField id="trip-load-weight" label="Load weight (lbs)" error={errors.load_weight_lbs}>
          <input
            id="trip-load-weight"
            type="number"
            value={loadWeightLbs}
            onChange={(e) => setLoadWeightLbs(Number(e.target.value))}
          />
        </FormField>

        <FormField
          id="trip-interval"
          label="Checkpoint interval (miles)"
          error={errors.interval_miles}
        >
          <select
            id="trip-interval"
            value={intervalMiles}
            onChange={(e) => setIntervalMiles(Number(e.target.value) as 10 | 25 | 50)}
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </FormField>
      </div>

      <div className="trip-form-actions">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Finding routes…" : "Find routes"}
        </Button>
      </div>
    </form>
  );
}
