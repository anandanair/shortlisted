import { describe, expect, it } from "vitest";
import { SITES } from "@/lib/scraper/sources/registry";
import { countriesOf, coversPlace, KNOWN_COUNTRIES } from "./countries";
import { isSingaporePlan } from "./types";

describe("countriesOf", () => {
  it.each([
    ["Berlin", "DE"], ["Berlin, Germany", "DE"], ["München", "DE"], ["Muenchen", "DE"], ["Köln, Nordrhein-Westfalen", "DE"], ["Düsseldorf", "DE"],
    ["Frankfurt am Main", "DE"], ["Berlin Metropolitan Area", "DE"], ["DEUTSCHLAND", "DE"], ["Remote, Germany", "DE"],
    ["London", "GB"], ["Greater London", "GB"], ["United Kingdom", "GB"], ["UK", "GB"], ["Edinburgh, Scotland", "GB"],
    ["Paris", "FR"], ["Lyon, France", "FR"], ["Zürich", "CH"], ["Genève, Suisse", "CH"], ["St. Gallen", "CH"],
    ["Amsterdam", "NL"], ["The Hague", "NL"], ["Den Haag, Nederland", "NL"], ["Singapore", "SG"], ["Singapore, Singapore", "SG"],
  ])("%s is in %s", (place, code) => expect(countriesOf(place)).toEqual([code]));

  it("the country counts more than the city", () => {
    expect(countriesOf("London, Ontario, Canada")).toEqual(["CA"]);
    expect(countriesOf("Paris, Texas, United States")).toEqual(["US"]);
    expect(countriesOf("Sydney, New South Wales")).toEqual(["AU"]);
    expect(countriesOf("New England")).toEqual(["US"]);
    expect(countriesOf("London, Ontario")).toEqual(["CA"]);
    expect(countriesOf("New London")).toEqual(["US"]);
  });

  it("only whole words count", () => {
    for (const place of ["Berlingen", "Essendon", "Ukraine", "Londonderry", "Parisot", "Bernau"]) expect(countriesOf(place), place).toEqual([]);
  });

  it("several countries", () => expect(countriesOf("Germany / Switzerland").sort()).toEqual(["CH", "DE"]));

  it("doesn't guess", () => {
    for (const place of ["", null, undefined, "Worldwide / Remote", "Europe", "東京", "Springfield"]) expect(countriesOf(place)).toEqual([]);
  });
});

it("knows every country a site covers", () => {
  for (const site of SITES) for (const code of site.countries) expect(KNOWN_COUNTRIES, `${site.id}: add ${code} to countries.ts`).toContain(code);
});

it("covers only the site's own countries", () => {
  expect(coversPlace("careers_future", "Singapore")).toBe(true);
  expect(coversPlace("careers_future", "Berlin")).toBe(false);
  expect(coversPlace("careers_future", undefined)).toBe(false);
  expect(coversPlace("arbeitnow", "Berlin")).toBe(true);
  expect(coversPlace("arbeitnow", "Singapore")).toBe(false);
  expect(coversPlace("arbeitnow", "Springfield")).toBe(false);
  for (const id of ["linkedin", "remote_ok", "fresh_remote_roles", "ats"] as const) expect(coversPlace(id, undefined)).toBe(true);
});

it("tells a Singapore plan", () => {
  const plan = (name: string) => ({ locations: [{ name, geoId: "", workModes: [] }] });
  expect(isSingaporePlan(plan("Singapore"))).toBe(true);
  expect(isSingaporePlan(plan("Berlin"))).toBe(false);
  expect(isSingaporePlan({ locations: [] })).toBe(false);
});
