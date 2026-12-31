import { PRESET_GEO_LOCATIONS } from "@/lib/setup/geoLocations";

/**
 * The main currency of a place, for the currency next to the lowest pay. A place is free text
 * ("Berlin", "Greater London", "Zürich, Switzerland"), so this knows every country's name, the
 * built-in places and the big cities. Anything else is unknown.
 */

/** Countries by currency. Without accents and in small letters, like the text they are looked for in. */
const COUNTRIES: Record<string, string> = {
  AED: "united arab emirates, uae",
  AFN: "afghanistan",
  ALL: "albania",
  AMD: "armenia",
  AOA: "angola",
  ARS: "argentina",
  AUD: "australia, christmas island, cocos keeling islands, kiribati, nauru, norfolk island, tuvalu",
  AWG: "aruba",
  AZN: "azerbaijan",
  BAM: "bosnia and herzegovina, bosnia herzegovina, bosnia",
  BBD: "barbados",
  BDT: "bangladesh",
  BHD: "bahrain",
  BIF: "burundi",
  BMD: "bermuda",
  BND: "brunei, brunei darussalam",
  BOB: "bolivia",
  BRL: "brazil, brasil",
  BSD: "bahamas",
  BTN: "bhutan",
  BWP: "botswana",
  BYN: "belarus",
  BZD: "belize",
  CAD: "canada",
  CDF: "democratic republic of the congo, democratic republic of congo, dr congo, drc, congo kinshasa",
  CHF: "switzerland, schweiz, suisse, svizzera, liechtenstein",
  CLP: "chile",
  CNY: "china, prc",
  COP: "colombia",
  CRC: "costa rica",
  CUP: "cuba",
  CVE: "cape verde, cabo verde",
  CZK: "czechia, czech republic",
  DJF: "djibouti",
  DKK: "denmark, danmark, faroe islands, greenland",
  DOP: "dominican republic",
  DZD: "algeria",
  EGP: "egypt",
  ERN: "eritrea",
  ETB: "ethiopia",
  EUR:
    "aland islands, andorra, austria, osterreich, belgium, belgie, belgique, bulgaria, croatia, cyprus, estonia, finland, suomi, france, french guiana, " +
    "germany, deutschland, greece, guadeloupe, ireland, republic of ireland, italy, italia, kosovo, latvia, lithuania, luxembourg, malta, martinique, " +
    "mayotte, monaco, montenegro, netherlands, nederland, holland, portugal, reunion, san marino, slovakia, slovenia, spain, espana, st barthelemy, " +
    "st martin, st pierre and miquelon, vatican, vatican city, holy see",
  FJD: "fiji",
  FKP: "falkland islands",
  GBP: "united kingdom, uk, u k, great britain, britain, england, scotland, wales, northern ireland, guernsey, isle of man, jersey",
  GEL: "georgia",
  GHS: "ghana",
  GIP: "gibraltar",
  GMD: "gambia",
  GNF: "guinea",
  GTQ: "guatemala",
  GYD: "guyana",
  HKD: "hong kong, hong kong china, hong kong sar china",
  HNL: "honduras",
  HTG: "haiti",
  HUF: "hungary",
  IDR: "indonesia",
  ILS: "israel, palestine, palestinian territories",
  INR: "india, bharat",
  IQD: "iraq",
  IRR: "iran",
  ISK: "iceland",
  JMD: "jamaica",
  JOD: "jordan",
  JPY: "japan",
  KES: "kenya",
  KGS: "kyrgyzstan",
  KHR: "cambodia",
  KMF: "comoros",
  KPW: "north korea",
  KRW: "south korea, korea",
  KWD: "kuwait",
  KYD: "cayman islands",
  KZT: "kazakhstan",
  LAK: "laos",
  LBP: "lebanon",
  LKR: "sri lanka",
  LRD: "liberia",
  LSL: "lesotho",
  LYD: "libya",
  MAD: "morocco, western sahara",
  MDL: "moldova",
  MGA: "madagascar",
  MKD: "north macedonia, macedonia",
  MMK: "myanmar, burma",
  MNT: "mongolia",
  MOP: "macau, macao, macau china, macao china, macau sar china, macao sar china",
  MRU: "mauritania",
  MUR: "mauritius",
  MVR: "maldives",
  MWK: "malawi",
  MXN: "mexico",
  MYR: "malaysia",
  MZN: "mozambique",
  NAD: "namibia",
  NGN: "nigeria",
  NIO: "nicaragua",
  NOK: "norway, norge, svalbard and jan mayen",
  NPR: "nepal",
  NZD: "new zealand, aotearoa, cook islands, niue, pitcairn islands, tokelau",
  OMR: "oman",
  PEN: "peru",
  PGK: "papua new guinea",
  PHP: "philippines",
  PKR: "pakistan",
  PLN: "poland, polska",
  PYG: "paraguay",
  QAR: "qatar",
  RON: "romania",
  RSD: "serbia",
  RUB: "russia, russian federation",
  RWF: "rwanda",
  SAR: "saudi arabia, ksa",
  SBD: "solomon islands",
  SCR: "seychelles",
  SDG: "sudan",
  SEK: "sweden, sverige",
  SGD: "singapore, singapura",
  SHP: "st helena",
  SLE: "sierra leone",
  SOS: "somalia",
  SRD: "suriname",
  SSP: "south sudan",
  STN: "sao tome and principe",
  SYP: "syria",
  SZL: "eswatini, swaziland",
  THB: "thailand",
  TJS: "tajikistan",
  TMT: "turkmenistan",
  TND: "tunisia",
  TOP: "tonga",
  TRY: "turkey, turkiye",
  TTD: "trinidad and tobago, trinidad",
  TWD: "taiwan, taiwan china",
  TZS: "tanzania",
  UAH: "ukraine",
  UGX: "uganda",
  USD:
    "united states, united states of america, usa, us, u s, u s a, america, american samoa, british indian ocean territory, british virgin islands, " +
    "caribbean netherlands, ecuador, el salvador, guam, marshall islands, micronesia, northern mariana islands, palau, panama, puerto rico, " +
    "timor leste, east timor, turks and caicos islands, us virgin islands, u s virgin islands, zimbabwe",
  UYU: "uruguay",
  UZS: "uzbekistan",
  VES: "venezuela",
  VND: "vietnam, viet nam",
  VUV: "vanuatu",
  WST: "samoa",
  XAF: "cameroon, central african republic, chad, republic of the congo, congo brazzaville, congo, equatorial guinea, gabon",
  XCD: "anguilla, antigua and barbuda, antigua, dominica, grenada, montserrat, st kitts and nevis, st lucia, st vincent and the grenadines, st vincent and grenadines",
  XCG: "curacao, sint maarten",
  XOF: "benin, burkina faso, cote d ivoire, ivory coast, guinea bissau, mali, niger, senegal, togo",
  XPF: "french polynesia, new caledonia, wallis and futuna",
  YER: "yemen",
  ZAR: "south africa",
  ZMW: "zambia",
};

/** States and provinces, which count like a country: "Paris, Texas" isn't in France. */
const STATES: Record<string, string> = {
  USD:
    "alabama, alaska, arizona, arkansas, california, colorado, connecticut, delaware, florida, hawaii, idaho, illinois, indiana, iowa, kansas, kentucky, " +
    "louisiana, maine, maryland, massachusetts, michigan, minnesota, mississippi, missouri, montana, nebraska, nevada, new england, new hampshire, " +
    "new jersey, new mexico, new york, north carolina, north dakota, ohio, oklahoma, oregon, pennsylvania, rhode island, south carolina, south dakota, " +
    "tennessee, texas, utah, vermont, virginia, washington, west virginia, wisconsin, wyoming, " +
    // The state or city shares its name with a country.
    "atlanta georgia, georgia united states, georgia usa, georgia us, jersey city",
  CAD: "alberta, british columbia, manitoba, new brunswick, newfoundland, nova scotia, ontario, prince edward island, quebec, saskatchewan",
  AUD: "new south wales, queensland, tasmania",
};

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

/** Regions that would otherwise look like the United States. */
const NO_COUNTRY = ["north america", "south america", "latin america", "central america"];

/** "Zürich, Schweiz" becomes "zurich schweiz". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\bsaint\b/g, "st");

type Name = { name: string; currency: string | null };
const namesIn = (table: Record<string, string>): Name[] =>
  Object.entries(table).flatMap(([currency, names]) => names.split(", ").map((name) => ({ name, currency })));
/** Longest first, so that "New South Wales" isn't also Wales. */
const longestFirst = (names: Name[]) => names.sort((a, b) => b.name.length - a.name.length);

const countryNames = longestFirst([...namesIn(COUNTRIES), ...namesIn(STATES), ...NO_COUNTRY.map((name) => ({ name, currency: null }))]);
const currencyOfCountry = new Map(countryNames.map((n) => [n.name, n.currency]));

const presetNames: Name[] = PRESET_GEO_LOCATIONS.flatMap((place) => {
  const currency = currencyOfCountry.get(plain(place.country));
  return currency ? [place.name, ...(place.aliases ?? [])].map((name) => ({ name: plain(name), currency })) : [];
});
const exactNames = new Map(presetNames.map((n) => [n.name, n.currency]));
/** Short ones ("in", "my") are words too, so they only count as the whole text. */
const cityNames = longestFirst([...namesIn(CITIES), ...presetNames.filter((n) => n.name.length >= 4)]);

function find(text: string, names: Name[]): (string | null)[] {
  const found = new Set<string | null>();
  let left = ` ${text} `;
  for (const { name, currency } of names) {
    if (!left.includes(` ${name} `)) continue;
    found.add(currency);
    left = left.replaceAll(` ${name} `, " | ");
  }
  return [...found];
}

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
