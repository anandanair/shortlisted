"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  MapPin,
  Search,
  Check,
  ChevronsUpDown,
  X,
  Globe,
  Plus,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { GeoLocationItem, placeOptions, resolveGeoLocation } from "@/lib/setup/geoLocations";

interface LocationComboboxProps {
  locations: GeoLocationItem[];
  selectedLocation: string;
  onSelect: (location: { name: string; geoId: string }) => void;
}

export function LocationCombobox({
  locations: initialLocations,
  selectedLocation,
  onSelect,
}: LocationComboboxProps) {
  const [locations, setLocations] = useState<GeoLocationItem[]>(initialLocations);
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Custom location entry mode
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customGeoId, setCustomGeoId] = useState("");
  const [isSavingCustom, setIsSavingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  // Sync external locations prop if updated
  useEffect(() => {
    if (initialLocations && initialLocations.length > 0) {
      setLocations((prev) => {
        // Merge without losing any dynamically added custom locations
        const existingGeoIds = new Set(initialLocations.map((l) => l.geo_id));
        const customAdded = prev.filter((l) => !existingGeoIds.has(l.geo_id));
        return [...initialLocations, ...customAdded];
      });
    }
  }, [initialLocations]);

  const { completions, typed, mentioned } = placeOptions(locations, searchQuery);

  const choose = (place: { name: string; geoId: string }) => {
    onSelect(place);
    setIsOpen(false);
    setIsAddingCustom(false);
    setSearchQuery("");
  };
  const handleSelect = (loc: GeoLocationItem) => choose({ name: loc.name, geoId: loc.geo_id });
  /** A place without a Geo ID: LinkedIn looks it up by its name. */
  const chooseTyped = (text: string) => {
    const { name, geoId } = resolveGeoLocation(text);
    choose({ name, geoId });
  };
  /** The first one offered, for Enter and for leaving the field. */
  const chooseFirst = () => {
    if (completions.length > 0) handleSelect(completions[0]);
    else chooseTyped(searchQuery);
  };

  // Close dropdown on outside click or commit typed location
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        if (searchQuery.trim()) {
          // Typed, but nothing clicked: keep it instead of going back to the old place.
          chooseFirst();
        }
        setIsOpen(false);
        setIsAddingCustom(false);
        setCustomError(null);
        setSearchQuery("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  });

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (searchQuery.trim()) chooseFirst();
    } else if (e.key === "Escape") {
      setIsOpen(false);
      setIsAddingCustom(false);
      setSearchQuery("");
    }
  };

  const handleStartCustom = (presetName?: string) => {
    setCustomName(presetName || searchQuery.trim() || "");
    setCustomGeoId("");
    setCustomError(null);
    setIsAddingCustom(true);
  };

  const handleSaveCustomLocation = async () => {
    const trimmedName = customName.trim();
    const trimmedGeoId = customGeoId.trim();

    if (!trimmedName) {
      setCustomError("Type a place first.");
      return;
    }

    if (!trimmedGeoId) {
      chooseTyped(trimmedName);
      return;
    }

    setIsSavingCustom(true);
    setCustomError(null);

    try {
      const res = await fetch("/api/setup/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          country: trimmedName,
          geo_id: trimmedGeoId,
          entity_type: "Custom",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "This place couldn't be saved.");
      }

      const newLoc: GeoLocationItem = {
        name: trimmedName,
        country: trimmedName,
        geo_id: trimmedGeoId,
        entity_type: "Custom",
        is_preset: false,
      };

      setLocations((prev) => [newLoc, ...prev.filter((l) => l.geo_id !== trimmedGeoId)]);
      onSelect({ name: trimmedName, geoId: trimmedGeoId });
      setIsOpen(false);
      setIsAddingCustom(false);
      setSearchQuery("");
    } catch (err: any) {
      setCustomError(err.message || "This place couldn't be saved.");
    } finally {
      setIsSavingCustom(false);
    }
  };

  const placeRow = (loc: GeoLocationItem) => {
    const isSelected = loc.name.toLowerCase() === selectedLocation.toLowerCase();
    const showCountry = Boolean(loc.country) && !loc.name.toLowerCase().includes(loc.country.toLowerCase());
    return (
      <button
        key={loc.geo_id || loc.name}
        type="button"
        onClick={() => handleSelect(loc)}
        className={`w-full text-left px-3.5 py-2.5 rounded-lg flex items-center justify-between text-xs transition ${
          isSelected
            ? "bg-primary-soft/80 text-primary-soft-foreground font-bold"
            : "text-foreground-secondary hover:bg-muted hover:text-foreground"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-6 h-6 rounded-md bg-surface-raised text-muted-foreground flex items-center justify-center shrink-0">
            {loc.name.includes("Worldwide") ? (
              <Globe className="w-3.5 h-3.5 text-primary" />
            ) : (
              <MapPin className="w-3.5 h-3.5 text-primary" />
            )}
          </div>
          <div className="truncate">
            <span className="font-semibold block truncate">{loc.name}</span>
            {showCountry && <span className="text-[10px] text-subtle-foreground block truncate">{loc.country}</span>}
          </div>
        </div>

        {isSelected && <Check className="w-4 h-4 text-primary shrink-0 ml-2" />}
      </button>
    );
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Combobox Trigger / Search Input */}
      <div
        onClick={() => {
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`relative w-full flex items-center bg-card border rounded-xl transition cursor-text ${
          isOpen
            ? "border-primary ring-2 ring-primary/20 shadow-xs"
            : "border-border-strong hover:border-border-strong"
        }`}
      >
        <div className="pl-3.5 pr-2 py-2.5 text-subtle-foreground pointer-events-none flex items-center">
          <MapPin className="w-4 h-4 text-primary shrink-0" />
        </div>

        <input
          ref={inputRef}
          type="text"
          value={isOpen ? searchQuery : selectedLocation}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
            if (isAddingCustom) setIsAddingCustom(false);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={selectedLocation || "City or country"}
          className="w-full py-2.5 pr-9 text-xs sm:text-sm font-semibold text-foreground bg-transparent focus:outline-none placeholder:text-subtle-foreground"
        />

        <div className="absolute right-2.5 flex items-center gap-1">
          {isOpen && searchQuery && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSearchQuery("");
                inputRef.current?.focus();
              }}
              className="p-1 text-subtle-foreground hover:text-muted-foreground rounded-full hover:bg-surface-raised transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronsUpDown className="w-4 h-4 text-subtle-foreground pointer-events-none" />
        </div>
      </div>

      {/* Floating Dropdown */}
      {isOpen && (
        <div className="absolute z-50 mt-1.5 w-full bg-card border border-border rounded-xl shadow-xl overflow-hidden animate-in fade-in-50 zoom-in-95 duration-100">
          {!isAddingCustom ? (
            <div className="max-h-64 overflow-y-auto divide-y divide-border/80 p-1">
              {completions.map(placeRow)}
              {typed && (
                <button
                  type="button"
                  onClick={() => chooseTyped(typed)}
                  className="w-full text-left px-3.5 py-2.5 rounded-lg flex items-center gap-2.5 text-xs font-semibold text-foreground-secondary hover:bg-muted hover:text-foreground transition"
                >
                  <span className="w-6 h-6 rounded-md bg-surface-raised flex items-center justify-center shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-primary" />
                  </span>
                  <span className="truncate">Use &quot;{typed}&quot;</span>
                </button>
              )}
              {mentioned.map(placeRow)}

              {/* Custom Location Option */}
              <div className="p-1 border-t border-border">
                <button
                  type="button"
                  onClick={() => handleStartCustom(searchQuery.trim())}
                  className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-xs font-bold text-primary hover:bg-primary-soft transition"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Add a place with its LinkedIn ID</span>
                </button>
              </div>
            </div>
          ) : (
            /* Custom Location Form Inline */
            <div className="p-4 space-y-3 bg-muted/80">
              <div className="flex items-center justify-between pb-2 border-b border-border">
                <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <MapPin className="w-4 h-4 text-primary" />
                  <span>Add a place</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddingCustom(false)}
                  className="text-subtle-foreground hover:text-muted-foreground p-0.5 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {customError && (
                <p className="text-xs text-danger bg-danger-soft border border-danger-border p-2 rounded-lg font-medium">
                  {customError}
                </p>
              )}

              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] font-bold text-foreground-secondary">
                    Place
                  </label>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. Munich, Germany or Austin, TX"
                    className="w-full mt-1 px-3 py-1.5 text-xs bg-card border border-border-strong rounded-lg focus:outline-none focus:ring-2 focus:ring-primary text-foreground"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-bold text-foreground-secondary">
                      LinkedIn ID (optional)
                    </label>
                    <a
                      href={`https://www.linkedin.com/jobs/search/?keywords=developer&location=${encodeURIComponent(
                        customName || "Singapore"
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-bold text-primary hover:underline inline-flex items-center gap-0.5"
                    >
                      <span>Find on LinkedIn</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                  <input
                    type="text"
                    value={customGeoId}
                    onChange={(e) => setCustomGeoId(e.target.value)}
                    placeholder="e.g. 100477049"
                    className="w-full mt-1 px-3 py-1.5 text-xs font-mono bg-card border border-border-strong rounded-lg focus:outline-none focus:ring-2 focus:ring-primary text-foreground"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Only needed when LinkedIn shows jobs from the wrong place. It&apos;s the number after <code>geoId=</code> in the address of a LinkedIn search.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsAddingCustom(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground-secondary rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSavingCustom || !customName.trim()}
                  onClick={handleSaveCustomLocation}
                  className="px-4 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold rounded-lg transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSavingCustom ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
