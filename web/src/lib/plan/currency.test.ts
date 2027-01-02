import { describe, expect, it } from "vitest";
import { PRESET_GEO_LOCATIONS } from "@/lib/setup/geoLocations";
import { currencyOfPlace, payCurrency } from "./currency";

describe("currencyOfPlace", () => {
  it.each([
    ["Singapore", "SGD"],
    ["Germany", "EUR"],
    ["London", "GBP"],
    ["Greater London, United Kingdom", "GBP"],
    ["Zürich, Schweiz", "CHF"],
    ["Osaka, Japan", "JPY"],
    ["Dubai / United Arab Emirates", "AED"],
    ["Petaling Jaya", "MYR"],
    ["São Paulo, Brazil", "BRL"],
    ["Côte d'Ivoire", "XOF"],
    ["Hong Kong SAR, China", "HKD"],
    ["Remote, UK", "GBP"],
    ["U.S.", "USD"],
    ["in", "INR"],
  ])("knows %s", (place, currency) => {
    expect(currencyOfPlace(place)).toBe(currency);
  });

  it.each([
    ["London, Ontario", "CAD"],
    ["Paris, Texas", "USD"],
    ["New London", "USD"],
    ["Sydney, New South Wales", "AUD"],
    ["Belfast, Northern Ireland", "GBP"],
    ["Newark, New Jersey", "USD"],
    ["Jersey City, NJ", "USD"],
    ["Jersey City, New Jersey", "USD"],
    ["St Helier, Jersey", "GBP"],
    ["Albuquerque, New Mexico", "USD"],
    ["Port Moresby, Papua New Guinea", "PGK"],
    ["Juba, South Sudan", "SSP"],
    ["Tbilisi, Georgia", "GEL"],
    ["Atlanta, Georgia", "USD"],
    ["Savannah, Georgia, United States", "USD"],
  ])("isn't confused by a name in another name: %s", (place, currency) => {
    expect(currencyOfPlace(place)).toBe(currency);
  });

  it("takes the currency several countries share, and none when they differ", () => {
    expect(currencyOfPlace("Germany or France")).toBe("EUR");
    expect(currencyOfPlace("Singapore or Malaysia")).toBeNull();
  });

  it.each(["", "  ", "Remote", "Worldwide / Remote", "Europe", "Latin America", "Springfield", "Work in my city", "東京"])("doesn't guess for %j", (place) => {
    expect(currencyOfPlace(place)).toBeNull();
  });

  it("doesn't guess without a place", () => {
    expect(currencyOfPlace(undefined)).toBeNull();
    expect(currencyOfPlace(null)).toBeNull();
  });

  it("knows every built-in place", () => {
    const unknown = PRESET_GEO_LOCATIONS.filter((p) => p.country !== "Worldwide" && !currencyOfPlace(p.name)).map((p) => p.name);
    expect(unknown).toEqual([]);
  });

  it("knows every country's name, with a currency the app can show", () => {
    const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
    // Not countries, old countries, or places where nobody lives.
    const skip = new Set("AC AN AQ BU BV CP CQ CS DD DG EA EU EZ FX GS HM IC NT QO QU SU TA TF TP UM UN XA XB XK YD YU ZR ZZ".split(" "));
    const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
    const countries = letters
      .flatMap((a) => letters.map((b) => a + b))
      .filter((code) => !skip.has(code))
      .flatMap((code) => names.of(code) ?? []);
    expect(countries.length).toBeGreaterThan(230);
    expect(countries.filter((name) => !currencyOfPlace(name))).toEqual([]);
    const known = new Set(Intl.supportedValuesOf("currency"));
    expect(countries.filter((name) => !known.has(currencyOfPlace(name)!))).toEqual([]);
  });
});

describe("payCurrency", () => {
  const none = { saved: null, picked: null, place: undefined, resumeLocation: "" };

  it("follows the place while there is no amount", () => {
    expect(payCurrency({ ...none, place: "Singapore" })).toEqual({ currency: "SGD", offer: null });
    expect(payCurrency({ ...none, place: "London" })).toEqual({ currency: "GBP", offer: null });
  });

  it("keeps the currency of an amount and offers the place's", () => {
    expect(payCurrency({ ...none, saved: "SGD", place: "London" })).toEqual({ currency: "SGD", offer: "GBP" });
    expect(payCurrency({ ...none, saved: "GBP", place: "London" })).toEqual({ currency: "GBP", offer: null });
  });

  it("keeps a currency picked by hand when the place changes", () => {
    expect(payCurrency({ ...none, picked: "CHF", place: "London" })).toEqual({ currency: "CHF", offer: null });
  });

  it("uses the resume's country for an unknown place, otherwise USD, and offers nothing", () => {
    expect(payCurrency({ ...none, place: "Remote", resumeLocation: "Leeds, UK" })).toEqual({ currency: "GBP", offer: null });
    expect(payCurrency({ ...none, place: "Remote" })).toEqual({ currency: "USD", offer: null });
    expect(payCurrency({ ...none, saved: "SGD", place: "Remote", resumeLocation: "Leeds, UK" })).toEqual({ currency: "SGD", offer: null });
  });
});
