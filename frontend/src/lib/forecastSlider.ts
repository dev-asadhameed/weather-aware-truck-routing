import type { Checkpoint } from "../api/types";

export function sliderValueToForecastHour(sliderValue: number, departureTime: string): Date {
  const departure = new Date(departureTime);
  return new Date(departure.getTime() + sliderValue * 60 * 60 * 1000);
}

export const MAX_SLIDER_HOURS = 48;

// Bounded by the given checkpoints' own duration -- callers must pass only
// the checkpoints of the route the slider should reflect (e.g. the
// currently selected route), not every candidate route combined, or a
// longer unselected route's duration leaks into the cap shown to the user.
export function sliderMaxHours(checkpoints: Checkpoint[], departureTime: string): number {
  if (checkpoints.length === 0) {
    return MAX_SLIDER_HOURS;
  }
  const departureMs = new Date(departureTime).getTime();
  const tripDurationHours = Math.ceil(
    Math.max(...checkpoints.map((cp) => (new Date(cp.eta).getTime() - departureMs) / (60 * 60 * 1000)))
  );
  return Math.min(MAX_SLIDER_HOURS, Math.max(tripDurationHours, 0));
}
