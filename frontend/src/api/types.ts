export type RiskLevel = "Low" | "Moderate" | "High" | "Severe" | "No Travel";

export interface Checkpoint {
  sequence: number;
  distance_miles: number;
  lat: number;
  lon: number;
  eta: string;
  segment_miles: number;
  risk: RiskLevel;
  wind_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
}

export interface RouteSummary {
  route_id: string;
  checkpoints: Checkpoint[];
  route_geometry: [number, number][];
  total_distance_miles: number;
  total_duration_s: number;
  severe_miles: number;
  high_miles: number;
  avg_risk_score: number;
  recommended: boolean;
  caution: boolean;
}

export interface TripSearchRequest {
  origin: string;
  destination: string;
  departure_time: string;
  load_weight_lbs: number;
  interval_miles: 10 | 25 | 50;
}
