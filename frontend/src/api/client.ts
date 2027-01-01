import type { RouteSummary, TripSearchRequest } from "./types";

export async function searchTrip(request: TripSearchRequest): Promise<RouteSummary[]> {
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/api/search/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  const data = await response.json();
  return data.routes as RouteSummary[];
}

async function extractErrorMessage(response: Response): Promise<string> {
  let data: { errors?: Record<string, string>; detail?: string } | null = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON body (e.g. a framework's HTML error page) -- fall through.
  }

  if (data?.errors) {
    return Object.values(data.errors).join(", ");
  }
  if (data?.detail) {
    return data.detail;
  }
  return response.statusText || `Request failed with status ${response.status}`;
}
