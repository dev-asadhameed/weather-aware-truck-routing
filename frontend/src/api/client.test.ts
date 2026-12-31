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
    ).rejects.toThrow("too close to destination");
  });

  it("falls back to data.detail when there is no errors key (e.g. DRF throttling)", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ detail: "Request was throttled. Expected available in 60 seconds." }),
    }) as unknown as typeof fetch;

    await expect(
      searchTrip({
        origin: "A",
        destination: "B",
        departure_time: "2026-01-01T00:00:00Z",
        load_weight_lbs: 10000,
        interval_miles: 25,
      })
    ).rejects.toThrow("Request was throttled");
  });

  it("falls back to the response status when the body isn't JSON (e.g. a 500 HTML page)", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: async () => {
        throw new SyntaxError("Unexpected token '<'");
      },
    }) as unknown as typeof fetch;

    await expect(
      searchTrip({
        origin: "A",
        destination: "B",
        departure_time: "2026-01-01T00:00:00Z",
        load_weight_lbs: 10000,
        interval_miles: 25,
      })
    ).rejects.toThrow("Internal Server Error");
  });
});
