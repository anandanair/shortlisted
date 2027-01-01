import { PRESET_GEO_LOCATIONS } from "@/lib/setup/geoLocations";
import { countryNames, currencyOfCountry, find, longestFirst, namesIn, plain, type Name } from "./country-names";

/**
 * The main currency of a place, for the currency next to the lowest pay. A place is free text
 * ("Berlin", "Greater London", "Zürich, Switzerland"), so this knows every country's name, the
 * built-in places and the big cities. Anything else is unknown.
 */

/** The largest cities where the built-in places only have the country, or not even that. */
const CITIES: Record<string, string> = {
  EUR:
    "berlin, hamburg, munich, munchen, muenchen, cologne, koln, koeln, frankfurt, stuttgart, dusseldorf, duesseldorf, leipzig, dortmund, essen, bremen, " +
    "dresden, hanover, hannover, nuremberg, nurnberg, nuernberg, duisburg, bochum, wuppertal, bielefeld, bonn, munster, muenster, mannheim, karlsruhe, " +
    "augsburg, wiesbaden, freiburg, mainz, heidelberg, " +
    "paris, marseille, marseilles, lyon, lyons, toulouse, nice, nantes, montpellier, strasbourg, bordeaux, lille, rennes, grenoble, " +
    "amsterdam, rotterdam, the hague, den haag, utrecht, eindhoven, groningen, tilburg, almere, breda, nijmegen, arnhem, haarlem, maastricht",
  GBP:
    "london, birmingham, manchester, leeds, glasgow, liverpool, newcastle upon tyne, sheffield, bristol, edinburgh, leicester, nottingham, cardiff, " +
    "belfast, southampton, brighton, coventry, aberdeen, oxford, cambridge",
  CHF: "zurich, zuerich, geneva, geneve, genf, basel, bale, lausanne, bern, berne, winterthur, lucerne, luzern, lugano, zug, st gallen",
};

const presetNames: Name[] = PRESET_GEO_LOCATIONS.flatMap((place) => {
  const currency = currencyOfCountry.get(plain(place.country));
  return currency ? [place.name, ...(place.aliases ?? [])].map((name) => ({ name: plain(name), currency })) : [];
});
const exactNames = new Map(presetNames.map((n) => [n.name, n.currency]));
/** Short ones ("in", "my") are words too, so they only count as the whole text. */
const cityNames = longestFirst([...namesIn(CITIES), ...presetNames.filter((n) => n.name.length >= 4)]);

/**
 * The currency of a place, or null when it's unknown or could be more than one. A country's name
 * counts more than a city's: "London, Canada" is in Canada.
 */
export function currencyOfPlace(place: string | null | undefined): string | null {
  const text = plain(place ?? "");
  const exact = exactNames.get(text);
  if (exact) return exact;
  const countries = find(text, countryNames);
  const found = (countries.length > 0 ? countries : find(text, cityNames)).filter((currency) => currency !== null);
  return found.length === 1 ? found[0] : null;
}

export interface PayCurrency {
  /** The currency to show next to the amount. */
  currency: string;
  /** The place's currency, to offer when a typed amount is in another one. */
  offer: string | null;
}

/** Which currency the lowest pay is in, and whether to offer the place's own. */
export function payCurrency(input: {
  /** The currency of a typed amount; null while there is none. */
  saved: string | null;
  /** Chosen by hand on this screen. */
  picked: string | null;
  place: string | null | undefined;
  resumeLocation: string | null | undefined;
}): PayCurrency {
  const local = currencyOfPlace(input.place);
  if (input.saved) return { currency: input.saved, offer: local && local !== input.saved ? local : null };
  return { currency: input.picked ?? local ?? currencyOfPlace(input.resumeLocation) ?? "USD", offer: null };
}
