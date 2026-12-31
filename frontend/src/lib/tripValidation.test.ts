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
});
