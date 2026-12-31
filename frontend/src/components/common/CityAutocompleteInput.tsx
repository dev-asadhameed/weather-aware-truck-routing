import { useEffect, useRef, useState } from "react";

import { fetchPlaceSuggestions, type PlaceSuggestion } from "../../lib/placeSuggestions";

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;

interface CityAutocompleteInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (suggestion: PlaceSuggestion) => void;
  countryFilter?: string | null;
  placeholder?: string;
}

export function CityAutocompleteInput({
  id,
  value,
  onChange,
  onSelect,
  countryFilter,
  placeholder,
}: CityAutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const debounceRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(debounceRef.current);

    if (value.trim().length < MIN_QUERY_LENGTH) {
      return;
    }

    debounceRef.current = window.setTimeout(async () => {
      const results = await fetchPlaceSuggestions(value, { countryCode: countryFilter });
      setSuggestions(results);
      setIsOpen(results.length > 0);
      setHighlightedIndex(-1);
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(debounceRef.current);
  }, [value, countryFilter]);

  const selectSuggestion = (suggestion: PlaceSuggestion) => {
    onChange(suggestion.placeName);
    onSelect(suggestion);
    setIsOpen(false);
    setSuggestions([]);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter" && highlightedIndex >= 0) {
      event.preventDefault();
      selectSuggestion(suggestions[highlightedIndex]);
    } else if (event.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div className="autocomplete">
      <input
        id={id}
        value={value}
        autoComplete="off"
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsOpen(suggestions.length > 0)}
        onBlur={() => window.setTimeout(() => setIsOpen(false), 150)}
      />
      {isOpen && value.trim().length >= MIN_QUERY_LENGTH && suggestions.length > 0 && (
        <ul className="autocomplete-list">
          {suggestions.map((suggestion, index) => (
            <li
              key={`${suggestion.placeName}-${index}`}
              className={index === highlightedIndex ? "autocomplete-item-active" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectSuggestion(suggestion)}
            >
              {suggestion.placeName}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
