import type { RiskLevel } from "../api/types";
import { riskColor } from "../lib/riskColor";

const RISK_LEVELS: RiskLevel[] = ["Low", "Moderate", "High", "Severe", "No Travel"];

export function RiskLegend() {
  return (
    <ul style={{ listStyle: "none", display: "flex", gap: 12, padding: 0 }}>
      {RISK_LEVELS.map((level) => (
        <li key={level} style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span
            style={{
              display: "inline-block",
              width: 12,
              height: 12,
              borderRadius: "50%",
              backgroundColor: riskColor(level),
            }}
          />
          {level}
        </li>
      ))}
    </ul>
  );
}
