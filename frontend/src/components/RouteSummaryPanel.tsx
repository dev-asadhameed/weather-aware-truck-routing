import type { RouteSummary } from "../api/types";
import { riskColor } from "../lib/riskColor";
import { cautionMessage } from "../lib/recommendationDisplay";

interface RouteSummaryPanelProps {
  routes: RouteSummary[];
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

export function RouteSummaryPanel({ routes }: RouteSummaryPanelProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {routes.map((route) => {
        const arrivalEta = route.checkpoints[route.checkpoints.length - 1]?.eta;
        const banner = cautionMessage(route);

        return (
          <div
            key={route.route_id}
            style={{
              border: route.recommended ? "2px solid #1565c0" : "1px solid #ccc",
              borderRadius: 8,
              padding: 12,
            }}
          >
            {route.recommended && <strong>Recommended route</strong>}
            {banner && (
              <div style={{ color: riskColor("Severe"), fontWeight: "bold" }}>{banner}</div>
            )}
            <div>Distance: {route.total_distance_miles.toFixed(1)} mi</div>
            <div>Duration: {formatDuration(route.total_duration_s)}</div>
            {arrivalEta && <div>ETA: {new Date(arrivalEta).toLocaleString()}</div>}
            <div>Severe miles: {route.severe_miles.toFixed(1)}</div>
            <div>High miles: {route.high_miles.toFixed(1)}</div>
            <div>Average risk score: {route.avg_risk_score.toFixed(2)}</div>
          </div>
        );
      })}
    </div>
  );
}
