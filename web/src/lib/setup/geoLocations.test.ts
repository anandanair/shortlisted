import { describe, expect, it } from "vitest";
import { currencyOfCountry, plain } from "../plan/country-names";
import { placeOptions, PRESET_GEO_LOCATIONS, resolveGeoLocation } from "./geoLocations";

const US = "103644278";
const SG = "102454443";

describe("resolveGeoLocation", () => {
  it("matches presets and exact aliases", () => {
    expect(resolveGeoLocation("Singapore").geoId).toBe(SG);
    expect(resolveGeoLocation("US").geoId).toBe(US);
    expect(resolveGeoLocation("usa").geoId).toBe(US);
  });

  it("matches longer aliases as whole words", () => {
    expect(resolveGeoLocation("London, UK").name).toBe(resolveGeoLocation("United Kingdom").name);
    expect(resolveGeoLocation("Bangalore, Karnataka").name).toBe(resolveGeoLocation("Bengaluru").name);
  });

  it.each(["San Francisco, CA", "Chicago", "Austin", "Berlin", "Dublin", "Jakarta, Indonesia", "Manila, Philippines"])(
    "does not map %s to India or Canada via 2-letter substrings",
    (place) => {
      const r = resolveGeoLocation(place);
      expect(r.name).not.toBe(resolveGeoLocation("India").name);
      expect(r.name).not.toBe(resolveGeoLocation("Canada").name);
    }
  );

  it("keeps a location-specific Geo ID instead of a fuzzy preset match", () => {
    const r = resolveGeoLocation("London, Ontario", "100025096");
    expect(r).toEqual({ name: "London, Ontario", geoId: "100025096", isPreset: false });
  });

  it("drops the stale Singapore Geo ID for non-Singapore custom locations", () => {
    expect(resolveGeoLocation("Lisbon, Portugal", SG).geoId).toBe("");
  });

  it("keeps a city when its country is in the list", () => {
    expect(resolveGeoLocation("Osaka, Japan")).toEqual({ name: "Osaka, Japan", geoId: "", isPreset: false });
    expect(resolveGeoLocation("Leeds, United Kingdom").name).toBe("Leeds, United Kingdom");
  });

  it.each([
    "London, Ontario", "London, Canada", "London Ontario", "London, ON", "London, ON N6A 1A1", "London, KY 40741", "New London", "New London, CT",
    "Vancouver, Washington", "Melbourne, FL", "Sydney, Nova Scotia", "Brisbane, CA", "Delhi, New York", "New England",
  ])("keeps %s, which only shares its name with a place in the list", (place) => {
    expect(resolveGeoLocation(place)).toEqual({ name: place, geoId: "", isPreset: false });
  });

  it.each([
    ["London, England", "United Kingdom"], ["Greater London", "United Kingdom"], ["London, SW1A 1AA", "United Kingdom"],
    ["Toronto, Ontario", "Canada"], ["Toronto, ON", "Canada"], ["Toronto, CA", "Canada"], ["Vancouver, BC, Canada", "Canada"],
    ["Sydney, New South Wales", "Australia"], ["Delhi, IN", "Delhi"], ["New Delhi, India", "Delhi"], ["Abu Dhabi, United Arab Emirates", "Dubai / United Arab Emirates"],
  ])("still finds %s in the list", (place, name) => {
    expect(resolveGeoLocation(place)).toMatchObject({ name, isPreset: true });
  });

  it.each([
    "Remote, Canada", "Canada, Remote", "Remote - Canada", "Remote (Canada)", "Canada (remote)", "Remote Canada", "Remote-Canada", "Fully remote, Canada",
    "Worldwide, Canada", "Global, Canada", "Anywhere, Canada", "Anywhere in Canada", "Work from home, Canada", "Canada, WFH", "Remote or hybrid, Canada",
    "REMOTE , CANADA", "Remote, Worldwide, Canada", "Remote, Toronto", "Remote, Canada only",
    "Remote OK, Canada", "Remote friendly, Canada", "Canada, remote possible", "Not remote, Canada", "Canada, no remote",
  ])("keeps the country in %s", (place) => {
    expect(resolveGeoLocation(place)).toEqual(resolveGeoLocation("Canada"));
    expect(resolveGeoLocation(place, "92000000")).toEqual(resolveGeoLocation("Canada"));
  });

  it.each([
    ["Remote, US", "United States"], ["Anywhere in the US", "United States"], ["Remote (UK)", "United Kingdom"], ["Remote, Singapore", "Singapore"],
    ["Remote, Dubai / UAE", "Dubai / United Arab Emirates"],
  ])("finds the place of %s in the list", (place, name) => {
    expect(resolveGeoLocation(place)).toMatchObject({ name, isPreset: true });
  });

  it.each([
    ["Remote, Portugal", "Portugal"], ["Portugal, Remote", "Portugal"], ["Remote (Lisbon, Portugal)", "Lisbon, Portugal"], ["Remote, Osaka, Japan", "Osaka, Japan"],
    ["Remote, London, Ontario", "London, Ontario"], ["Remote, Gary, IN", "Gary, IN"], ["Portland, OR, Remote", "Portland, OR"],
    ["Portland, OR Remote", "Portland, OR"], ["Columbus, IN Remote", "Columbus, IN"], ["Tulsa, OK (Remote)", "Tulsa, OK"], ["Lisbon, or remote", "Lisbon"], ["Remote, The Hague", "The Hague"],
    ["Work from home, Zürich", "Zürich"], ["Remote, 東京", "東京"], ["Remote, Stratford-upon-Avon", "Stratford-upon-Avon"],
    ["Bonifacio Global City", "Bonifacio Global City"], ["Global City, Taguig", "Global City, Taguig"],
  ])("doesn't turn %s into Worldwide", (place, name) => {
    expect(resolveGeoLocation(place)).toEqual({ name, geoId: "", isPreset: false });
  });

  it.each([
    "Remote", "Worldwide", "Anywhere", "Global", "WFH", "Work from home", "Worldwide / Remote", "Remote, Worldwide", "Remote (global)", "Fully remote",
    "100% remote", "Remote jobs", "Work from anywhere", "Anywhere in the world", "Remote or hybrid", "Remote, any country", "Anywhere except India",
  ])("keeps %s as Worldwide", (place) => {
    expect(resolveGeoLocation(place)).toEqual({ name: "Worldwide / Remote", geoId: "92000000", isPreset: true });
  });

  it("keeps a remote place that has its own Geo ID", () => {
    expect(resolveGeoLocation("Remote, Portugal", "100364837")).toEqual({ name: "Remote, Portugal", geoId: "100364837", isPreset: false });
  });

  it("drops the Geo ID of a place in another country", () => {
    expect(resolveGeoLocation("London, Ontario", "102257491")).toEqual({ name: "London, Ontario", geoId: "", isPreset: false });
  });

  it.each(["South America", "Latin America", "North America", "Central America", "south america", "Southern America", "Northern America", "Latin America and the Caribbean"])(
    "keeps the region %s as typed",
    (place) => {
      const asTyped = { name: place, geoId: "", isPreset: false };
      expect(resolveGeoLocation(place)).toEqual(asTyped);
      expect(resolveGeoLocation(place, US)).toEqual(asTyped);
      expect(resolveGeoLocation(place, SG)).toEqual(asTyped);
      expect(resolveGeoLocation(place, "91000011")).toEqual({ ...asTyped, geoId: "91000011" });
      expect(resolveGeoLocation(`Remote, ${place}`)).toEqual(asTyped);
    }
  );

  it.each(["America", "United States", "USA", "United States of America", "United States and Latin America", "Remote, America"])(
    "still turns %s into United States",
    (place) => {
      expect(resolveGeoLocation(place)).toEqual({ name: "United States", geoId: US, isPreset: true });
    }
  );

  it("keeps how a city is found next to its country or region", () => {
    expect(resolveGeoLocation("New York, United States")).toEqual({ name: "New York, United States", geoId: "", isPreset: false });
    expect(resolveGeoLocation("Toronto, North America").name).toBe("Canada");
  });

  it("can tell the countries in the list apart by currency", () => {
    const countries = [...new Set(PRESET_GEO_LOCATIONS.map((p) => p.country))].filter((c) => c !== "Worldwide");
    const currencies = countries.map((c) => currencyOfCountry.get(plain(c)));
    expect(currencies).not.toContain(undefined);
    expect(new Set(currencies).size).toBe(countries.length);
  });

  it("defaults to Singapore for empty input", () => {
    expect(resolveGeoLocation("").geoId).toBe(SG);
  });
});

describe("placeOptions", () => {
  const options = (text: string, places = PRESET_GEO_LOCATIONS) => {
    const { completions, typed, mentioned } = placeOptions(places, text);
    return { completions: completions.map((l) => l.name), typed, mentioned: mentioned.map((l) => l.name) };
  };

  it.each(["Berlin", "Berlin, Germany", "Dublin", "Austin", "Munich", "東京"])("offers only the typed place for %s", (place) => {
    expect(options(place)).toEqual({ completions: [], typed: place, mentioned: [] });
  });

  it("completes a name that is half typed, before the typed text", () => {
    expect(options("singap")).toEqual({ completions: ["Singapore"], typed: "singap", mentioned: [] });
    expect(options("Tok").completions).toEqual(["Japan"]);
  });

  it("doesn't offer the typed text for a place in the list", () => {
    for (const place of ["Singapore", "uk", "London", "Dubai, UAE"]) expect(options(place).typed, place).toBeNull();
    expect(options("uk").completions).toEqual(["United Kingdom"]);
  });

  it("offers the typed city before the country it mentions", () => {
    expect(options("Osaka, Japan")).toEqual({ completions: [], typed: "Osaka, Japan", mentioned: ["Japan"] });
  });

  it("offers the typed place first when it only shares a name with one in the list", () => {
    expect(options("London, Ontario")).toMatchObject({ completions: [], typed: "London, Ontario" });
    expect(options("London, Canada")).toMatchObject({ completions: [], typed: "London, Canada" });
    expect(options("New London")).toMatchObject({ completions: [], typed: "New London" });
  });

  it("offers only the typed region, not the United States", () => {
    for (const place of ["South America", "Southern America", "Latin America", "North America", "Northern America", "Central America"]) {
      expect(options(place), place).toEqual({ completions: [], typed: place, mentioned: [] });
    }
    expect(options("America")).toEqual({ completions: ["United States"], typed: null, mentioned: [] });
  });

  // The app lists the saved places by name, so Delhi comes before India.
  const byName = [...PRESET_GEO_LOCATIONS].sort((a, b) => a.name.localeCompare(b.name));

  it.each(["India", "india", "Remote, India", "in", "Ind"])("offers India before its cities for %s", (place) => {
    expect(options(place, byName).completions).toEqual(["India", "Delhi", "Greater Bengaluru Area", "Mumbai Metropolitan Region"]);
  });

  it("offers the place that fits the text best first", () => {
    expect(options("Malaysia", byName).completions).toEqual(["Malaysia", "Kuala Lumpur", "Selangor"]);
    expect(options("Delhi", byName).completions).toEqual(["Delhi"]);
    expect(options("united", byName).completions).toEqual(["Dubai / United Arab Emirates", "United Kingdom", "United States"]);
    // The user's own London, not the country that also goes by that name.
    const own = [...byName, { name: "London", country: "London", geo_id: "123" }];
    expect(options("London", own).completions).toEqual(["London", "United Kingdom"]);
  });

  it("finds the user's own places", () => {
    const own = [...PRESET_GEO_LOCATIONS, { name: "Lisbon", country: "Lisbon", geo_id: "123" }];
    expect(options("lis", own).completions).toEqual(["Lisbon"]);
    expect(options("Lisbon", own).typed).toBeNull();
  });

  it("offers the place of a text that also names remote work", () => {
    expect(options("Remote, Canada")).toEqual({ completions: ["Canada"], typed: null, mentioned: ["Worldwide / Remote"] });
    expect(options("Remote, Can").completions).toEqual(["Canada"]);
    expect(options("Remote, Portugal")).toEqual({ completions: [], typed: "Portugal", mentioned: ["Worldwide / Remote"] });
    expect(options("Remote").completions).toEqual(["Worldwide / Remote"]);
    expect(options("Fully remote")).toEqual({ completions: [], typed: null, mentioned: ["Worldwide / Remote"] });
  });

  it("lists everything when nothing is typed", () => {
    expect(options(" ")).toEqual({ completions: PRESET_GEO_LOCATIONS.map((l) => l.name), typed: null, mentioned: [] });
  });
});
