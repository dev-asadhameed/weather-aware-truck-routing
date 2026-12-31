import { useState } from "react";
import { Layer, Map, Marker, Popup, Source } from "react-map-gl/mapbox";
import "mapbox-gl/dist/mapbox-gl.css";

import type { Checkpoint, RouteSummary } from "../api/types";
import { riskColor } from "../lib/riskColor";

interface RouteMapProps {
  routes: RouteSummary[];
  children?: React.ReactNode;
}

const DEFAULT_VIEW_STATE = {
  longitude: -98.35,
  latitude: 39.5,
  zoom: 3,
};

export function RouteMap({ routes, children }: RouteMapProps) {
  const [selected, setSelected] = useState<Checkpoint | null>(null);

  const firstCheckpoint = routes[0]?.checkpoints[0];
  const initialViewState = firstCheckpoint
    ? { longitude: firstCheckpoint.lon, latitude: firstCheckpoint.lat, zoom: 5 }
    : DEFAULT_VIEW_STATE;

  return (
    <Map
      mapboxAccessToken={import.meta.env.VITE_MAPBOX_TOKEN}
      initialViewState={initialViewState}
      style={{ width: "100%", height: "500px" }}
      mapStyle="mapbox://styles/mapbox/streets-v12"
    >
      {routes.map((route) => (
        <Source
          key={route.route_id}
          id={`route-${route.route_id}`}
          type="geojson"
          data={{
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: route.route_geometry.map(([lat, lon]) => [lon, lat]),
            },
          }}
        >
          <Layer
            id={`route-line-${route.route_id}`}
            type="line"
            paint={{
              "line-color": route.recommended ? "#1565c0" : "#9e9e9e",
              "line-width": route.recommended ? 5 : 3,
            }}
          />
        </Source>
      ))}

      {routes.flatMap((route) =>
        route.checkpoints.map((checkpoint) => (
          <Marker
            key={`${route.route_id}-${checkpoint.sequence}`}
            longitude={checkpoint.lon}
            latitude={checkpoint.lat}
            color={riskColor(checkpoint.risk)}
            onClick={(event) => {
              event.originalEvent.stopPropagation();
              setSelected(checkpoint);
            }}
          />
        ))
      )}

      {selected && (
        <Popup
          longitude={selected.lon}
          latitude={selected.lat}
          onClose={() => setSelected(null)}
          closeOnClick={false}
        >
          <div>
            <div>Risk: {selected.risk}</div>
            <div>ETA: {new Date(selected.eta).toLocaleString()}</div>
          </div>
        </Popup>
      )}

      {children}
    </Map>
  );
}
