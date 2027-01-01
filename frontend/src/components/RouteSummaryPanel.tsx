import type { RouteSummary } from "../api/types";
import { cautionMessage } from "../lib/recommendationDisplay";

interface RouteSummaryPanelProps {
  routes: RouteSummary[];
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string) => void;
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

export function RouteSummaryPanel({ routes, selectedRouteId, onSelectRoute }: RouteSummaryPanelProps) {
  return (
    <div className="route-summary-list">
      {routes.map((route) => {
        const arrivalEta = route.checkpoints[route.checkpoints.length - 1]?.eta;
        const banner = cautionMessage(route);
        const isSelected = route.route_id === selectedRouteId;

        return (
          <button
            key={route.route_id}
            type="button"
            onClick={() => onSelectRoute(route.route_id)}
            aria-pressed={isSelected}
            className={["route-card", isSelected && "route-card-selected"].filter(Boolean).join(" ")}
          >
            {route.recommended && <div className="route-card-badge">Recommended route</div>}
            {banner && <div className="route-card-caution">{banner}</div>}

            <dl className="route-stats">
              <div>
                <dt>Distance</dt>
                <dd>{route.total_distance_miles.toFixed(1)} mi</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{formatDuration(route.total_duration_s)}</dd>
              </div>
              {arrivalEta && (
                <div>
                  <dt>ETA</dt>
                  <dd>{new Date(arrivalEta).toLocaleString()}</dd>
                </div>
              )}
              <div>
                <dt>Severe miles</dt>
                <dd>{route.severe_miles.toFixed(1)}</dd>
              </div>
              <div>
                <dt>High miles</dt>
                <dd>{route.high_miles.toFixed(1)}</dd>
              </div>
              <div>
                <dt>Avg risk score</dt>
                <dd>{route.avg_risk_score.toFixed(2)}</dd>
              </div>
            </dl>
          </button>
        );
      })}
    </div>
  );
}
