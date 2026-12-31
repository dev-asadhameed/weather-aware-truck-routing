import { describe, expect, it } from "vitest";

import { riskColor } from "./riskColor";

describe("riskColor", () => {
  it("returns a distinct color for each risk level", () => {
    const levels = ["Low", "Moderate", "High", "Severe", "No Travel"] as const;
    const colors = levels.map(riskColor);
    expect(new Set(colors).size).toBe(5);
  });
});
