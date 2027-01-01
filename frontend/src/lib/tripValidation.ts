import { z } from "zod";

import type { TripSearchRequest } from "../api/types";

export interface TripFormErrors {
  origin?: string;
  destination?: string;
  departure_time?: string;
  load_weight_lbs?: string;
  interval_miles?: string;
}

const MAX_LOAD_WEIGHT_LBS = 200000;
const MAX_DEPARTURE_DAYS_OUT = 14;

// Mirrors backend/trip/serializers.py:TripSearchRequestSerializer exactly --
// see DECISIONS.md for why these two must be kept in sync by hand.
const tripSearchSchema = z.object({
  origin: z
    .string({ error: "Origin is required" })
    .trim()
    .min(1, "Origin is required"),
  destination: z
    .string({ error: "Destination is required" })
    .trim()
    .min(1, "Destination is required"),
  departure_time: z
    .string({ error: "Departure time is required" })
    .min(1, "Departure time is required")
    .superRefine((value, ctx) => {
      const parsed = new Date(value);
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({ code: "custom", message: "Departure time must be a valid date" });
        return;
      }
      const now = Date.now();
      const maxDeparture = now + MAX_DEPARTURE_DAYS_OUT * 24 * 60 * 60 * 1000;
      if (parsed.getTime() <= now) {
        ctx.addIssue({ code: "custom", message: "Departure time must be in the future" });
      } else if (parsed.getTime() > maxDeparture) {
        ctx.addIssue({
          code: "custom",
          message: `Departure time must be within ${MAX_DEPARTURE_DAYS_OUT} days`,
        });
      }
    }),
  load_weight_lbs: z
    .number({ error: "Load weight must be greater than zero" })
    .positive("Load weight must be greater than zero")
    .max(
      MAX_LOAD_WEIGHT_LBS,
      `Load weight must be at most ${MAX_LOAD_WEIGHT_LBS.toLocaleString()} lbs`
    ),
  interval_miles: z.union([z.literal(10), z.literal(25), z.literal(50)], {
    error: "Checkpoint interval must be 10, 25, or 50 miles",
  }),
});

export function validateTripInput(input: Partial<TripSearchRequest>): TripFormErrors {
  const result = tripSearchSchema.safeParse(input);
  if (result.success) {
    return {};
  }

  const errors: TripFormErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof TripFormErrors | undefined;
    if (field && !errors[field]) {
      errors[field] = issue.message;
    }
  }
  return errors;
}
