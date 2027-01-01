export interface PlaceSuggestion {
  placeName: string;
  lat: number;
  lon: number;
  countryCode: string | null;
}

interface MapboxContextEntry {
  id?: string;
  short_code?: string;
}

interface MapboxFeature {
  place_name: string;
  center: [number, number];
  context?: MapboxContextEntry[];
}

export async function fetchPlaceSuggestions(
  query: string,
  options: { countryCode?: string | null } = {}
): Promise<PlaceSuggestion[]> {
  if (!query.trim()) {
    return [];
  }

  const params = new URLSearchParams({
    access_token: import.meta.env.VITE_MAPBOX_TOKEN,
    autocomplete: "true",
    types: "place",
  });
  if (options.countryCode) {
    params.set("country", options.countryCode.toLowerCase());
  }

  const response = await fetch(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?${params.toString()}`
  );

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as { features?: MapboxFeature[] };
  return (data.features ?? []).map((feature) => {
    const [lon, lat] = feature.center;
    const countryContext = (feature.context ?? []).find((entry) =>
      entry.id?.startsWith("country.")
    );
    return {
      placeName: feature.place_name,
      lat,
      lon,
      countryCode: countryContext?.short_code ? countryContext.short_code.toUpperCase() : null,
    };
  });
}
