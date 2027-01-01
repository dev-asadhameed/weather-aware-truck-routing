import { useEffect, useRef, useState } from "react";
import { Layer, Map, Marker, Popup, Source, type MapRef } from "react-map-gl/mapbox";
import "mapbox-gl/dist/mapbox-gl.css";

import type { Checkpoint, RouteSummary } from "../api/types";
import { riskColor } from "../lib/riskColor";

interface RouteMapProps {
  routes: RouteSummary[];
  selectedRouteId: string | null;
  children?: React.ReactNode;
}

const DEFAULT_VIEW_STATE = {
  longitude: -98.35,
  latitude: 39.5,
  zoom: 3,
};

const RECOMMENDED_ROUTE_COLOR = "#1565c0";
const ALTERNATE_ROUTE_COLORS = ["#e65100", "#6a1b9a", "#00897b"];

function routeLineColor(route: RouteSummary, alternateIndex: number): string {
  if (route.recommended) {
    return RECOMMENDED_ROUTE_COLOR;
  }
  return ALTERNATE_ROUTE_COLORS[alternateIndex % ALTERNATE_ROUTE_COLORS.length];
}

export function RouteMap({ routes, selectedRouteId, children }: RouteMapProps) {
  const [selected, setSelected] = useState<Checkpoint | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const mapRef = useRef<MapRef | null>(null);

  const selectedRoute = routes.find((route) => route.route_id === selectedRouteId) ?? null;

  let nextAlternateIndex = 0;
  const routesWithColor = routes.map((route) => ({
    route,
    color: routeLineColor(route, route.recommended ? 0 : nextAlternateIndex++),
  }));

  useEffect(() => {
    // Gated on the map's own `load` event, not just ref presence --
    // fitBounds needs the underlying Mapbox GL instance (and its
    // container's measured size) to actually be ready, which isn't
    // guaranteed the instant the ref is attached.
    if (!mapLoaded || !mapRef.current) {
      return;
    }
    // Fit to the selected route alone so picking a different candidate
    // route actually moves the map, rather than always fitting every
    // route's combined bounds regardless of what's selected.
    const allPoints = selectedRoute ? selectedRoute.route_geometry : routes.flatMap((route) => route.route_geometry);
    if (allPoints.length === 0) {
      return;
    }

    // A manual loop instead of Math.min/max(...array): the route
    // polyline is sent uncompressed/unsimplified (DECISIONS.md §7) and
    // can hold thousands of points, which risks a stack-size error when
    // spread into a function call.
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const [lat, lon] of allPoints) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }

    mapRef.current.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      { padding: 60, duration: 0 }
    );
  }, [routes, mapLoaded, selectedRoute]);

  return (
    <Map
      ref={mapRef}
      onLoad={() => setMapLoaded(true)}
      mapboxAccessToken={import.meta.env.VITE_MAPBOX_TOKEN}
      initialViewState={DEFAULT_VIEW_STATE}
      style={{ width: "100%", height: "500px" }}
      mapStyle="mapbox://styles/mapbox/streets-v12"
    >
      {routesWithColor.map(({ route, color }) => {
        const isSelected = route.route_id === selectedRouteId;
        return (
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
                "line-color": color,
                "line-width": isSelected ? 6 : 3,
                "line-opacity": isSelected ? 1 : 0.55,
              }}
            />
          </Source>
        );
      })}

      {selectedRoute?.checkpoints.map((checkpoint) => (
        <Marker
          key={`${selectedRoute.route_id}-${checkpoint.sequence}`}
          longitude={checkpoint.lon}
          latitude={checkpoint.lat}
          color={riskColor(checkpoint.risk)}
          onClick={(event) => {
            event.originalEvent.stopPropagation();
            setSelected(checkpoint);
          }}
        />
      ))}

      {selected && (
        <Popup
          longitude={selected.lon}
          latitude={selected.lat}
          onClose={() => setSelected(null)}
          closeOnClick={false}
        >
          <div>
            <div>Distance: {selected.distance_miles.toFixed(1)} mi</div>
            <div>Risk: {selected.risk}</div>
            <div>ETA: {new Date(selected.eta).toLocaleString()}</div>
          </div>
        </Popup>
      )}

      {children}
    </Map>
  );
}
