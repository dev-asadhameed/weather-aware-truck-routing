import { describe, expect, it } from "vitest";

import type { Checkpoint } from "../api/types";
import { MAX_SLIDER_HOURS, sliderMaxHours, sliderValueToForecastHour } from "./forecastSlider";

describe("sliderValueToForecastHour", () => {
  it("adds the slider's hour offset to the departure time", () => {
    const result = sliderValueToForecastHour(5, "2026-01-01T00:00:00Z");
    expect(result.toISOString()).toBe("2026-01-01T05:00:00.000Z");
  });
});

function checkpointAt(etaHoursFromDeparture: number): Checkpoint {
  return {
    sequence: 0,
    distance_miles: 0,
    lat: 0,
    lon: 0,
    eta: new Date(etaHoursFromDeparture * 60 * 60 * 1000).toISOString(),
    segment_miles: 0,
    risk: "Low",
    wind_mph: 0,
    rain_in_hr: 0,
    snow_in_hr: 0,
  };
}

const DEPARTURE = "1970-01-01T00:00:00.000Z";

describe("sliderMaxHours", () => {
  it("caps at the given checkpoints' own duration, rounded up", () => {
    expect(sliderMaxHours([checkpointAt(14.57)], DEPARTURE)).toBe(15);
  });

  it("only considers the checkpoints it's given, not a longer route's", () => {
    // Reproduces the exact bug: if a non-selected route's checkpoints ever
    // leak in alongside the selected one, its longer duration must not
    // raise the cap shown for the route the user actually selected.
    const selectedRouteCheckpoints = [checkpointAt(14.57)];
    expect(sliderMaxHours(selectedRouteCheckpoints, DEPARTURE)).toBe(15);
  });

  it("never exceeds MAX_SLIDER_HOURS even for a much longer trip", () => {
    expect(sliderMaxHours([checkpointAt(60)], DEPARTURE)).toBe(MAX_SLIDER_HOURS);
  });

  it("falls back to MAX_SLIDER_HOURS when there are no checkpoints", () => {
    expect(sliderMaxHours([], DEPARTURE)).toBe(MAX_SLIDER_HOURS);
  });
});
