import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { searchTrip } from "./api/client";
import type { TripSearchRequest } from "./api/types";
import { HeatmapLayer } from "./components/HeatmapLayer";
import { RiskLegend } from "./components/RiskLegend";
import { RouteMap } from "./components/RouteMap";
import { RouteSummaryPanel } from "./components/RouteSummaryPanel";
import { TripForm } from "./components/TripForm";

function App() {
  const [departureTime, setDepartureTime] = useState("");
  const [sliderHour, setSliderHour] = useState(0);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  const searchMutation = useMutation({ mutationFn: searchTrip });
  const routes = searchMutation.data ?? [];
  const activeRouteId =
    selectedRouteId ?? routes.find((route) => route.recommended)?.route_id ?? routes[0]?.route_id ?? null;

  const handleSubmit = (request: TripSearchRequest) => {
    setDepartureTime(request.departure_time);
    setSliderHour(0);
    setSelectedRouteId(null);
    searchMutation.mutate(request);
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>Weather-Aware Truck Routing</h1>
        <p>Plan the safest route for your next load, based on forecast weather along the way.</p>
      </header>

      <main className="app-main">
        <section className="card">
          <TripForm onSubmit={handleSubmit} submitting={searchMutation.isPending} />
        </section>

        {searchMutation.isError && (
          <p className="status-message status-error" role="alert">
            {searchMutation.error instanceof Error
              ? searchMutation.error.message
              : "Something went wrong"}
          </p>
        )}

        {routes.length > 0 && (
          <section className="results">
            <RiskLegend />
            <div className="map-card">
              <RouteMap routes={routes} selectedRouteId={activeRouteId}>
                <HeatmapLayer
                  routes={routes}
                  selectedRouteId={activeRouteId}
                  departureTime={departureTime}
                  sliderHour={sliderHour}
                  onSliderChange={setSliderHour}
                />
              </RouteMap>
            </div>
            <RouteSummaryPanel
              routes={routes}
              selectedRouteId={activeRouteId}
              onSelectRoute={setSelectedRouteId}
            />
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
