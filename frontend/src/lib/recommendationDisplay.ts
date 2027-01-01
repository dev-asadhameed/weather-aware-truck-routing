import type { RouteSummary } from "../api/types";

export function cautionMessage(route: RouteSummary): string | null {
  if (!route.recommended || !route.caution) {
    return null;
  }
  return "This is the safest of the available routes, not necessarily safe — it still includes severe or no-travel conditions.";
}
