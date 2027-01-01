import type { RiskLevel } from "../api/types";
import { riskColor } from "../lib/riskColor";

const RISK_LEVELS: RiskLevel[] = ["Low", "Moderate", "High", "Severe", "No Travel"];

export function RiskLegend() {
  return (
    <ul className="legend">
      {RISK_LEVELS.map((level) => (
        <li key={level}>
          <span
            className="legend-swatch"
            style={{ backgroundColor: riskColor(level) }}
          />
          {level}
        </li>
      ))}
    </ul>
  );
}
