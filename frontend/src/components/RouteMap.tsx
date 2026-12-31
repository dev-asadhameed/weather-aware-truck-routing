import { useEffect, useRef, useState } from "react";
import { Layer, Map, Marker, Popup, Source, type MapRef } from "react-map-gl/mapbox";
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
  const mapRef = useRef<MapRef | null>(null);

  useEffect(() => {
    const allPoints = routes.flatMap((route) => route.route_geometry);
    if (!mapRef.current || allPoints.length === 0) {
      return;
    }

    const lats = allPoints.map(([lat]) => lat);
    const lons = allPoints.map(([, lon]) => lon);
    mapRef.current.fitBounds(
      [
        [Math.min(...lons), Math.min(...lats)],
        [Math.max(...lons), Math.max(...lats)],
      ],
      { padding: 60, duration: 0 }
    );
  }, [routes]);

  return (
    <Map
      ref={mapRef}
      mapboxAccessToken={import.meta.env.VITE_MAPBOX_TOKEN}
      initialViewState={DEFAULT_VIEW_STATE}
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
