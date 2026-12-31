import { describe, expect, it, vi } from "vitest";

import { searchTrip } from "./client";

describe("searchTrip", () => {
  it("returns parsed routes on success", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ routes: [{ route_id: "0", recommended: true }] }),
    }) as unknown as typeof fetch;

    const routes = await searchTrip({
      origin: "A",
      destination: "B",
      departure_time: "2026-01-01T00:00:00Z",
      load_weight_lbs: 10000,
      interval_miles: 25,
    });
    expect(routes).toHaveLength(1);
    expect(routes[0].recommended).toBe(true);
  });

  it("throws with the server's error message on a non-ok response", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ errors: { origin: "too close to destination" } }),
    }) as unknown as typeof fetch;

    await expect(
      searchTrip({
        origin: "A",
        destination: "A",
        departure_time: "2026-01-01T00:00:00Z",
        load_weight_lbs: 10000,
        interval_miles: 25,
      })
    ).rejects.toThrow();
  });
});
