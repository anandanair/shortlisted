import { SITES, type SiteId } from "@/lib/scraper/sources/registry";

/**
 * Which country a place is in, for job sites that only cover some countries. A place is free text
 * ("Berlin", "Greater London", "Zürich, Switzerland"), so this knows the names people type for
 * the countries our sites cover. Anything else is unknown, and an unknown place isn't covered.
 */

/** English and local names. Without accents and in small letters, like the text they are looked for in. */
const COUNTRY_NAMES: Record<string, string[]> = {
  SG: ["singapore", "singapura"],
  DE: ["germany", "deutschland", "bundesrepublik"],
  GB: ["united kingdom", "uk", "great britain", "britain", "england", "scotland", "wales", "northern ireland"],
  FR: ["france"],
  CH: ["switzerland", "schweiz", "suisse", "svizzera"],
  NL: ["netherlands", "the netherlands", "nederland", "holland"],
  // Not covered by any site. Only here because they have a Paris, a London or a New England too.
  US: ["united states", "usa", "us", "america", "new england", "new london"],
  CA: ["canada", "ontario"],
  AU: ["australia", "new south wales"],
};

/** The largest cities. */
const CITY_NAMES: Record<string, string[]> = {
  DE: [
    "berlin", "hamburg", "munich", "munchen", "muenchen", "cologne", "koln", "koeln", "frankfurt", "stuttgart", "dusseldorf", "duesseldorf",
    "leipzig", "dortmund", "essen", "bremen", "dresden", "hanover", "hannover", "nuremberg", "nurnberg", "nuernberg", "duisburg", "bochum",
    "wuppertal", "bielefeld", "bonn", "munster", "muenster", "mannheim", "karlsruhe", "augsburg", "wiesbaden", "freiburg", "mainz", "heidelberg",
  ],
  GB: [
    "london", "birmingham", "manchester", "leeds", "glasgow", "liverpool", "newcastle upon tyne", "sheffield", "bristol", "edinburgh", "leicester",
    "nottingham", "cardiff", "belfast", "southampton", "brighton", "coventry", "aberdeen", "oxford", "cambridge",
  ],
  FR: ["paris", "marseille", "marseilles", "lyon", "lyons", "toulouse", "nice", "nantes", "montpellier", "strasbourg", "bordeaux", "lille", "rennes", "grenoble"],
  CH: ["zurich", "zuerich", "geneva", "geneve", "genf", "basel", "bale", "lausanne", "bern", "berne", "winterthur", "lucerne", "luzern", "lugano", "zug", "st gallen"],
  NL: ["amsterdam", "rotterdam", "the hague", "den haag", "utrecht", "eindhoven", "groningen", "tilburg", "almere", "breda", "nijmegen", "arnhem", "haarlem", "maastricht"],
};

/** "Zürich, Schweiz" becomes " zurich schweiz ". */
const plain = (text: string) =>
  ` ${text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Longest first, so that "New South Wales" isn't also Wales. */
const byLength = (names: Record<string, string[]>) =>
  Object.entries(names)
    .flatMap(([code, list]) => list.map((name) => ({ code, name })))
    .sort((a, b) => b.name.length - a.name.length);
const COUNTRIES = byLength(COUNTRY_NAMES);
const CITIES = byLength(CITY_NAMES);

function find(text: string, names: { code: string; name: string }[]): string[] {
  const codes = new Set<string>();
  let left = text;
  for (const { code, name } of names) {
    if (!left.includes(` ${name} `)) continue;
    codes.add(code);
    left = left.replaceAll(` ${name} `, " | ");
  }
  return [...codes];
}

/** Country codes of a place. A country's name counts more than a city's: "London, Canada" is in Canada. */
export function countriesOf(place: string | null | undefined): string[] {
  const text = plain(place ?? "");
  const countries = find(text, COUNTRIES);
  return countries.length > 0 ? countries : find(text, CITIES);
}

const siteCountries = new Map(SITES.map((site) => [site.id, site.countries] as const));

/** Country codes this table has names for. */
export const KNOWN_COUNTRIES = Object.keys(COUNTRY_NAMES);

/** Whether a job site has jobs in this place. A site without countries has them everywhere. */
export function coversPlace(id: SiteId, place: string | null | undefined): boolean {
  const countries = siteCountries.get(id) ?? [];
  return countries.length === 0 || countriesOf(place).some((code) => countries.includes(code));
}
