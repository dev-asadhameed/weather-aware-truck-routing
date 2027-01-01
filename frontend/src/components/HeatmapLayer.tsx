import { Layer, Source } from "react-map-gl/mapbox";

import type { RiskLevel, RouteSummary } from "../api/types";
import { sliderMaxHours, sliderValueToForecastHour } from "../lib/forecastSlider";
import { riskColor } from "../lib/riskColor";

interface HeatmapLayerProps {
  routes: RouteSummary[];
  selectedRouteId: string | null;
  departureTime: string;
  sliderHour: number;
  onSliderChange: (sliderHour: number) => void;
}

const RISK_WEIGHT: Record<RiskLevel, number> = {
  Low: 1,
  Moderate: 2,
  High: 3,
  Severe: 4,
  "No Travel": 5,
};
const MAX_RISK_WEIGHT = 5;

const WINDOW_MS = 60 * 60 * 1000;

export function HeatmapLayer({
  routes,
  selectedRouteId,
  departureTime,
  sliderHour,
  onSliderChange,
}: HeatmapLayerProps) {
  // Scoped to the selected route alone -- otherwise a longer unselected
  // candidate route's checkpoints raise the slider's cap (and leak into
  // the heatmap itself) for a route the user didn't pick.
  const selectedRoute = routes.find((route) => route.route_id === selectedRouteId) ?? null;
  const allCheckpoints = selectedRoute ? selectedRoute.checkpoints : [];

  const sliderMax = sliderMaxHours(allCheckpoints, departureTime);

  const slider = (
    <label
      style={{
        position: "absolute",
        bottom: 16,
        left: 16,
        background: "white",
        padding: "8px 12px",
        borderRadius: 4,
        zIndex: 1,
      }}
    >
      Forecast hour: {sliderHour}h
      <input
        type="range"
        min={0}
        max={sliderMax}
        value={Math.min(sliderHour, sliderMax)}
        onChange={(e) => onSliderChange(Number(e.target.value))}
      />
    </label>
  );

  if (allCheckpoints.length === 0) {
    return slider;
  }

  const targetHour = sliderValueToForecastHour(sliderHour, departureTime);

  const activeCheckpoints = allCheckpoints.filter(
    (cp) => Math.abs(new Date(cp.eta).getTime() - targetHour.getTime()) <= WINDOW_MS
  );

  if (activeCheckpoints.length === 0) {
    return (
      <>
        <div
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            background: "white",
            padding: "8px 12px",
            borderRadius: 4,
            zIndex: 1,
          }}
        >
          No forecast checkpoints near this hour along the route.
        </div>
        {slider}
      </>
    );
  }

  const featureCollection = {
    type: "FeatureCollection" as const,
    features: activeCheckpoints.map((cp) => ({
      type: "Feature" as const,
      properties: { risk_weight: RISK_WEIGHT[cp.risk] / MAX_RISK_WEIGHT },
      geometry: { type: "Point" as const, coordinates: [cp.lon, cp.lat] },
    })),
  };

  return (
    <>
      <Source id="weather-heatmap" type="geojson" data={featureCollection}>
        <Layer
          id="weather-heatmap-layer"
          type="heatmap"
          paint={{
            "heatmap-weight": ["get", "risk_weight"],
            "heatmap-intensity": 1,
            "heatmap-radius": 25,
            "heatmap-opacity": 0.7,
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0,
              "rgba(0,0,0,0)",
              0.2,
              riskColor("Low"),
              0.4,
              riskColor("Moderate"),
              0.6,
              riskColor("High"),
              0.8,
              riskColor("Severe"),
              1,
              riskColor("No Travel"),
            ],
          }}
        />
      </Source>
      {slider}
    </>
  );
}
