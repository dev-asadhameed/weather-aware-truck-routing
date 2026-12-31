import { describe, expect, it } from "vitest";

import type { RouteSummary } from "../api/types";
import { cautionMessage } from "./recommendationDisplay";

const base: RouteSummary = {
  route_id: "0",
  checkpoints: [],
  route_geometry: [],
  total_distance_miles: 0,
  total_duration_s: 0,
  severe_miles: 0,
  high_miles: 0,
  avg_risk_score: 0,
  recommended: false,
  caution: false,
};

describe("cautionMessage", () => {
  it("returns null when the route is not recommended", () => {
    expect(cautionMessage({ ...base, caution: true })).toBeNull();
  });
  it("returns null when recommended but no caution", () => {
    expect(cautionMessage({ ...base, recommended: true, caution: false })).toBeNull();
  });
  it("returns a warning string when recommended and cautioned", () => {
    expect(cautionMessage({ ...base, recommended: true, caution: true })).toMatch(/safest/i);
  });
});
