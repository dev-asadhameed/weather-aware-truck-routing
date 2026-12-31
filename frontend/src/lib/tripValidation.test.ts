import { describe, expect, it } from "vitest";

import { validateTripInput } from "./tripValidation";

describe("validateTripInput", () => {
  it("flags a non-positive load weight", () => {
    const errors = validateTripInput({ load_weight_lbs: 0 });
    expect(errors.load_weight_lbs).toBeDefined();
  });
  it("flags a missing origin", () => {
    const errors = validateTripInput({ origin: "" });
    expect(errors.origin).toBeDefined();
  });
  it("passes a fully valid input", () => {
    const errors = validateTripInput({
      origin: "Chicago, IL",
      destination: "Denver, CO",
      departure_time: new Date(Date.now() + 3600_000).toISOString(),
      load_weight_lbs: 20000,
      interval_miles: 25,
    });
    expect(Object.keys(errors)).toHaveLength(0);
  });

  // Parity with backend/trip/serializers.py:TripSearchRequestSerializer
  it("flags a load weight over the backend's 200,000 lb max", () => {
    const errors = validateTripInput({ load_weight_lbs: 200001 });
    expect(errors.load_weight_lbs).toBeDefined();
  });

  it("accepts a load weight at exactly the 200,000 lb max", () => {
    const errors = validateTripInput({
      origin: "Chicago, IL",
      destination: "Denver, CO",
      departure_time: new Date(Date.now() + 3600_000).toISOString(),
      load_weight_lbs: 200000,
      interval_miles: 25,
    });
    expect(errors.load_weight_lbs).toBeUndefined();
  });

  it("flags a departure time more than 14 days out", () => {
    const tooFar = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const errors = validateTripInput({ departure_time: tooFar });
    expect(errors.departure_time).toBeDefined();
  });

  it("accepts a departure time within 14 days", () => {
    const withinWindow = new Date(Date.now() + 13 * 24 * 60 * 60 * 1000).toISOString();
    const errors = validateTripInput({
      origin: "Chicago, IL",
      destination: "Denver, CO",
      departure_time: withinWindow,
      load_weight_lbs: 20000,
      interval_miles: 25,
    });
    expect(errors.departure_time).toBeUndefined();
  });

  it("flags an interval_miles value outside {10, 25, 50}", () => {
    const errors = validateTripInput({ interval_miles: 17 as 10 | 25 | 50 });
    expect(errors.interval_miles).toBeDefined();
  });
});
