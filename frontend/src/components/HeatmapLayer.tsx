import { Layer, Source } from "react-map-gl/mapbox";

import type { RiskLevel, RouteSummary } from "../api/types";
import { sliderValueToForecastHour } from "../lib/forecastSlider";

interface HeatmapLayerProps {
  routes: RouteSummary[];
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

const WINDOW_MS = 60 * 60 * 1000;

export function HeatmapLayer({ routes, sliderHour, onSliderChange }: HeatmapLayerProps) {
  const allCheckpoints = routes.flatMap((route) => route.checkpoints);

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
        max={48}
        value={sliderHour}
        onChange={(e) => onSliderChange(Number(e.target.value))}
      />
    </label>
  );

  if (allCheckpoints.length === 0) {
    return slider;
  }

  const earliestEta = allCheckpoints.reduce(
    (earliest, cp) => (cp.eta < earliest ? cp.eta : earliest),
    allCheckpoints[0].eta
  );
  const targetHour = sliderValueToForecastHour(sliderHour, earliestEta);

  const activeCheckpoints = allCheckpoints.filter(
    (cp) => Math.abs(new Date(cp.eta).getTime() - targetHour.getTime()) <= WINDOW_MS
  );

  const featureCollection = {
    type: "FeatureCollection" as const,
    features: activeCheckpoints.map((cp) => ({
      type: "Feature" as const,
      properties: { risk_score: RISK_WEIGHT[cp.risk] },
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
            "heatmap-weight": ["get", "risk_score"],
            "heatmap-intensity": 1,
            "heatmap-radius": 25,
            "heatmap-opacity": 0.7,
          }}
        />
      </Source>
      {slider}
    </>
  );
}
