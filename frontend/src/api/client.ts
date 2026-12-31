import type { RouteSummary, TripSearchRequest } from "./types";

export async function searchTrip(request: TripSearchRequest): Promise<RouteSummary[]> {
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/api/search/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(JSON.stringify(data.errors));
  }

  return data.routes as RouteSummary[];
}
