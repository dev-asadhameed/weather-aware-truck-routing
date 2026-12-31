import { useState } from "react";

import { searchTrip } from "./api/client";
import type { RouteSummary, TripSearchRequest } from "./api/types";
import { HeatmapLayer } from "./components/HeatmapLayer";
import { RiskLegend } from "./components/RiskLegend";
import { RouteMap } from "./components/RouteMap";
import { RouteSummaryPanel } from "./components/RouteSummaryPanel";
import { TripForm } from "./components/TripForm";

function App() {
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [departureTime, setDepartureTime] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sliderHour, setSliderHour] = useState(0);

  const handleSubmit = async (request: TripSearchRequest) => {
    setLoading(true);
    setError(null);
    try {
      const result = await searchTrip(request);
      setRoutes(result);
      setDepartureTime(request.departure_time);
      setSliderHour(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>Weather-Aware Truck Routing</h1>
        <p>Plan the safest route for your next load, based on forecast weather along the way.</p>
      </header>

      <main className="app-main">
        <section className="card">
          <TripForm onSubmit={handleSubmit} submitting={loading} />
        </section>

        {loading && <p className="status-message">Finding routes…</p>}
        {error && (
          <p className="status-message status-error" role="alert">
            {error}
          </p>
        )}

        {routes.length > 0 && (
          <section className="results">
            <RiskLegend />
            <div className="map-card">
              <RouteMap routes={routes}>
                <HeatmapLayer
                  routes={routes}
                  departureTime={departureTime}
                  sliderHour={sliderHour}
                  onSliderChange={setSliderHour}
                />
              </RouteMap>
            </div>
            <RouteSummaryPanel routes={routes} />
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
