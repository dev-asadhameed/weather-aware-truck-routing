import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CityAutocompleteInput } from "./CityAutocompleteInput";
import { fetchPlaceSuggestions } from "../../lib/placeSuggestions";

vi.mock("../../lib/placeSuggestions", () => ({
  fetchPlaceSuggestions: vi.fn(),
}));

const mockedFetch = vi.mocked(fetchPlaceSuggestions);

function ControlledAutocomplete() {
  const [value, setValue] = useState("");
  return (
    <CityAutocompleteInput
      id="test-input"
      value={value}
      onChange={setValue}
      onSelect={() => {}}
    />
  );
}

describe("CityAutocompleteInput", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedFetch.mockResolvedValue([
      { placeName: "Faisalabad, Punjab, Pakistan", lat: 31.4, lon: 73.1, countryCode: "PK" },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("does not reopen the dropdown after a selection once the debounce window passes", async () => {
    render(<ControlledAutocomplete />);
    const input = screen.getByRole("textbox");

    fireEvent.change(input, { target: { value: "Faisal" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(screen.queryByText("Faisalabad, Punjab, Pakistan")).not.toBeNull();

    fireEvent.click(screen.getByText("Faisalabad, Punjab, Pakistan"));
    expect(screen.queryByRole("list")).toBeNull();

    // Selecting calls onChange with the full place name, which re-runs the
    // same debounced-fetch effect with that value as the new query -- the
    // dropdown must stay closed once that debounce window elapses, not
    // silently reopen with a self-referential suggestion.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(screen.queryByRole("list")).toBeNull();
  });
});
