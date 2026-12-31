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
    <div>
      <h1>Weather-Aware Truck Routing</h1>
      <TripForm onSubmit={handleSubmit} />

      {loading && <p>Finding routes…</p>}
      {error && <p role="alert">{error}</p>}

      {routes.length > 0 && (
        <>
          <RiskLegend />
          <RouteMap routes={routes}>
            <HeatmapLayer
              routes={routes}
              departureTime={departureTime}
              sliderHour={sliderHour}
              onSliderChange={setSliderHour}
            />
          </RouteMap>
          <RouteSummaryPanel routes={routes} />
        </>
      )}
    </div>
  );
}

export default App;
