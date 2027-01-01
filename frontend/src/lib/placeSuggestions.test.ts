import { describe, expect, it, vi } from "vitest";

import { fetchPlaceSuggestions } from "./placeSuggestions";

describe("fetchPlaceSuggestions", () => {
  it("returns an empty list for a blank query without calling fetch", async () => {
    globalThis.fetch = vi.fn();
    const suggestions = await fetchPlaceSuggestions("   ");
    expect(suggestions).toEqual([]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("parses place name, coordinates, and country code from Mapbox's response", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            place_name: "Chicago, Illinois, United States",
            center: [-87.65, 41.85],
            context: [
              { id: "region.1", short_code: "US-IL" },
              { id: "country.1", short_code: "us" },
            ],
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const suggestions = await fetchPlaceSuggestions("Chic");

    expect(suggestions).toEqual([
      { placeName: "Chicago, Illinois, United States", lat: 41.85, lon: -87.65, countryCode: "US" },
    ]);
  });

  it("includes a country filter in the request when provided", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ features: [] }),
    }) as unknown as typeof fetch;

    await fetchPlaceSuggestions("Denver", { countryCode: "US" });

    const requestedUrl = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(requestedUrl).toContain("country=us");
  });

  it("returns an empty list when the request fails", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;
    const suggestions = await fetchPlaceSuggestions("Denver");
    expect(suggestions).toEqual([]);
  });

  it("defaults countryCode to null when no country context is present", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [{ place_name: "Somewhere", center: [1, 2] }],
      }),
    }) as unknown as typeof fetch;

    const suggestions = await fetchPlaceSuggestions("Some");
    expect(suggestions[0].countryCode).toBeNull();
  });
});
