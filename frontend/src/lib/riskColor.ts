import type { RiskLevel } from "../api/types";

const COLORS: Record<RiskLevel, string> = {
  Low: "#2e7d32",
  Moderate: "#f9a825",
  High: "#ef6c00",
  Severe: "#c62828",
  "No Travel": "#1a1a1a",
};

export function riskColor(risk: RiskLevel): string {
  return COLORS[risk];
}
