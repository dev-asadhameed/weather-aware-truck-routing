import { describe, expect, it } from "vitest";

import { sliderValueToForecastHour } from "./forecastSlider";

describe("sliderValueToForecastHour", () => {
  it("adds the slider's hour offset to the departure time", () => {
    const result = sliderValueToForecastHour(5, "2026-01-01T00:00:00Z");
    expect(result.toISOString()).toBe("2026-01-01T05:00:00.000Z");
  });
});
