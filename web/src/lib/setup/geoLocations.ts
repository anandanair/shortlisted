import { countryNames, currencyOfCountry, find, NO_COUNTRY, plain } from "../plan/country-names";

export interface GeoLocationItem {
  id?: string;
  name: string;
  country: string;
  geo_id: string;
  entity_type?: string;
  is_preset?: boolean;
  aliases?: string[];
}

export const PRESET_GEO_LOCATIONS: GeoLocationItem[] = [
  {
    name: "Dubai / United Arab Emirates",
    country: "United Arab Emirates",
    geo_id: "100205264",
    entity_type: "Metro / Country",
    is_preset: true,
    aliases: [
      "dubai",
      "uae",
      "dubai uae",
      "dubai / uae",
      "dubai, uae",
      "united arab emirates",
      "dxb",
      "abu dhabi",
      "sharjah",
    ],
  },
  {
    name: "Singapore",
    country: "Singapore",
    geo_id: "102454443",
    entity_type: "Country",
    is_preset: true,
    aliases: ["singapore", "sg", "singapore sg"],
  },
  {
    name: "Malaysia",
    country: "Malaysia",
    geo_id: "106604213",
    entity_type: "Country",
    is_preset: true,
    aliases: ["malaysia", "my"],
  },
  {
    name: "Kuala Lumpur",
    country: "Malaysia",
    geo_id: "104246733",
    entity_type: "Capital / Metro",
    is_preset: true,
    aliases: ["kuala lumpur", "kl", "klcc"],
  },
  {
    name: "Selangor",
    country: "Malaysia",
    geo_id: "105151591",
    entity_type: "State / Region",
    is_preset: true,
    aliases: ["selangor", "petaling jaya", "pj", "subang"],
  },
  {
    name: "India",
    country: "India",
    geo_id: "102713980",
    entity_type: "Country",
    is_preset: true,
    aliases: ["india", "in", "bharat"],
  },
  {
    name: "Greater Bengaluru Area",
    country: "India",
    geo_id: "90009633",
    entity_type: "Major Metro Hub",
    is_preset: true,
    aliases: ["bengaluru", "bangalore", "blr"],
  },
  {
    name: "Mumbai Metropolitan Region",
    country: "India",
    geo_id: "90009639",
    entity_type: "Major Metro Hub",
    is_preset: true,
    aliases: ["mumbai", "bombay", "mmr"],
  },
  {
    name: "Delhi",
    country: "India",
    geo_id: "106187582",
    entity_type: "Major Metro Hub",
    is_preset: true,
    aliases: ["delhi", "new delhi", "ncr", "gurugram", "noida"],
  },
  {
    name: "United States",
    country: "United States",
    geo_id: "103644278",
    entity_type: "Country",
    is_preset: true,
    aliases: ["united states", "us", "usa", "united states of america", "america"],
  },
  {
    name: "United Kingdom",
    country: "United Kingdom",
    geo_id: "102257491",
    entity_type: "Country",
    is_preset: true,
    aliases: ["united kingdom", "uk", "great britain", "britain", "england", "london"],
  },
  {
    name: "Canada",
    country: "Canada",
    geo_id: "101174742",
    entity_type: "Country",
    is_preset: true,
    aliases: ["canada", "ca", "toronto", "vancouver", "montreal"],
  },
  {
    name: "Australia",
    country: "Australia",
    geo_id: "101452733",
    entity_type: "Country",
    is_preset: true,
    aliases: ["australia", "au", "sydney", "melbourne", "brisbane"],
  },
  {
    name: "Japan",
    country: "Japan",
    geo_id: "101355337",
    entity_type: "Country",
    is_preset: true,
    aliases: ["japan", "jp", "tokyo"],
  },
  {
    name: "China",
    country: "China",
    geo_id: "102890883",
    entity_type: "Country",
    is_preset: true,
    aliases: ["china", "cn", "beijing", "shanghai", "shenzhen"],
  },
  {
    name: "Worldwide / Remote",
    country: "Worldwide",
    geo_id: "92000000",
    entity_type: "Global",
    is_preset: true,
    aliases: ["worldwide", "remote", "global", "anywhere", "work from home", "wfh"],
  },
];

const SINGAPORE_GEO_ID = "102454443";
const WORLDWIDE = "Worldwide / Remote";

/** Lowercases, turns separators ("/", ",", "-", ".") into spaces and collapses whitespace. */
function normalizeLocationText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** True when `phrase` occurs in `text` as whole words (both already normalized). */
function containsWholePhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

/** Leaves out regions: "South America" isn't the United States. */
function withoutRegions(text: string): string {
  return NO_COUNTRY.reduce((left, region) => left.replaceAll(` ${region} `, " | "), ` ${text} `).trim();
}

/** Like `containsWholePhrase`, but "New London" isn't London, and "South America" isn't America. */
function namesPlace(text: string, phrase: string): boolean {
  return containsWholePhrase(` ${withoutRegions(text)} `.replaceAll(` new ${phrase} `, " | "), phrase);
}

/** Words for remote work that aren't part of a place's name. "Global" only counts alone: "Bonifacio Global City" is a place. */
const REMOTE = "remote(?:ly)?|worldwide|anywhere|work from home|work from anywhere|wfh";
/** Words around them that say nothing about the place: "fully remote jobs in". */
const AROUND_REMOTE = "fully|100 ?%?|only|first|based|jobs?|roles?|positions?|work|working|from|in the world|in|within|or|and|hybrid|on-?site|ok|friendly|possible|no|not";
const WORD_START = "(?<![\\p{L}\\p{N}])";
const WORD_END = "(?![\\p{L}\\p{N}])";
const HAS_REMOTE = new RegExp(`${WORD_START}(?:${REMOTE})${WORD_END}`, "iu");
const LEADING = new RegExp(`^[^\\p{L}\\p{N}]*(?:${REMOTE}|${AROUND_REMOTE})${WORD_END}[^\\p{L}\\p{N}]*`, "iu");
const TRAILING = new RegExp(`[^\\p{L}\\p{N}]*${WORD_START}(?:${REMOTE}|${AROUND_REMOTE})[^\\p{L}\\p{N}]*$`, "iu");
/** "Anywhere except India" isn't India. */
const REMOTE_EXCEPT = new RegExp(`${WORD_START}(?:${REMOTE}|global)[^\\p{L}\\p{N}]+(?:except|excluding|but|outside|not)${WORD_END}`, "iu");
/** A state code that is also one of the words above: "Portland, OR Remote", "Columbus, IN Remote". */
const STATE_BEFORE_REMOTE = /^(?:OR|IN|OK)(?= )/;
/** Parts between commas that name no place. */
const NO_PLACE = /^(?:global|hybrid|on-?site|any (?:country|location|place|time ?zone))$/i;

/**
 * The place in a text that also names remote work: "Canada" for "Remote, Canada" and "Anywhere in
 * Canada". Empty when it names no place, null when it doesn't name remote work.
 */
function placeBesideRemote(text: string): string | null {
  if (REMOTE_EXCEPT.test(text)) return "";
  let namesRemote = false;
  const places = text.split(/[,;:|/()[\]]|\s[-–—]\s/).flatMap((part, index) => {
    let place = part.trim();
    if (HAS_REMOTE.test(place)) {
      const before = place;
      const state = index > 0 ? STATE_BEFORE_REMOTE.exec(place)?.[0] : undefined;
      // Only from the ends, so that a place's own name stays whole.
      for (let previous = ""; previous !== place; ) {
        previous = place;
        place = place.replace(LEADING, "").replace(TRAILING, "");
      }
      if (!HAS_REMOTE.test(place) && place !== before) {
        namesRemote = true;
        place ||= state ?? "";
      }
    }
    if (/^global$/i.test(place)) namesRemote = true;
    if (!place || NO_PLACE.test(place)) return [];
    return [place.replace(/^the (?=(?:us|usa|uk|uae|united)(?![\p{L}\p{N}]))/iu, "").replace(/ only$/i, "")];
  });
  return namesRemote ? places.join(", ") : null;
}

const US_STATE_CODES = new Set(
  ("al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa " +
    "wv wi wy dc").split(" ")
);
const PROVINCE_CODES = new Set("ab bc mb nb nl ns on pe qc sk".split(" "));
/** State codes that people also write for a country: "Toronto, CA", "Delhi, IN". */
const COUNTRY_CODES: Record<string, string> = { ca: "CAD", in: "INR" };

/** Currencies of a state or province code after a comma: "London, ON", "London, KY 40741". */
function currenciesOfCodes(text: string): string[] {
  return text.split(",").slice(1).flatMap((part) => {
    const code = /^([a-z]{2})( .*\d.*)?$/.exec(normalizeLocationText(part))?.[1];
    if (!code) return [];
    return [US_STATE_CODES.has(code) && "USD", PROVINCE_CODES.has(code) && "CAD", COUNTRY_CODES[code]].filter((c) => typeof c === "string");
  });
}

/**
 * True when a text names a country, state or province, and none in the preset's country: "London,
 * Ontario" isn't in the United Kingdom. Countries are told apart by currency, which is enough here:
 * no two presets in different countries share one.
 */
function isInAnotherCountry(text: string, preset: GeoLocationItem): boolean {
  const own = currencyOfCountry.get(plain(preset.country));
  if (!own) return false; // Worldwide
  const named = [...find(plain(text), countryNames), ...currenciesOfCodes(text)].filter((c) => c !== null);
  return named.length > 0 && !named.includes(own);
}

/**
 * Resolves a given location string and optional existing Geo ID against known presets and aliases.
 *
 * Critical Safety Rules:
 * 1. Matches aliases like "Dubai / UAE", "UAE", "Dubai", "US", "UK" directly to canonical preset & Geo ID.
 * 2. If the location is non-Singapore, but the existing Geo ID is Singapore's default (102454443),
 *    the stale Singapore Geo ID is discarded to prevent LinkedIn's guest API from incorrectly scoping
 *    the query to Singapore.
 */
export function resolveGeoLocation(
  locationName?: string | null,
  existingGeoId?: string | number | null
): { name: string; geoId: string; isPreset: boolean } {
  if (!locationName || typeof locationName !== "string" || !locationName.trim()) {
    return { name: "Singapore", geoId: "102454443", isPreset: true };
  }

  const trimmed = locationName.trim();
  const lower = trimmed.toLowerCase();
  const normalized = normalizeLocationText(trimmed);
  const strExistingGeoId =
    existingGeoId !== undefined && existingGeoId !== null ? String(existingGeoId).trim() : "";
  // A location-specific Geo ID the user already picked (e.g. from the LinkedIn geo lookup).
  // Preset Geo IDs do not count: they belong to whatever preset was selected before.
  const hasTrustedExistingGeoId =
    Boolean(strExistingGeoId) && !PRESET_GEO_LOCATIONS.some((p) => p.geo_id === strExistingGeoId);

  // 1. Exact match on preset name, country, or alias (any length, e.g. "US", "UK", "Dubai / UAE")
  const exactMatch = PRESET_GEO_LOCATIONS.find(
    (p) =>
      normalizeLocationText(p.name) === normalized ||
      normalizeLocationText(p.country) === normalized ||
      (p.aliases || []).some((a) => normalizeLocationText(a) === normalized)
  );
  // Text in another script is lost in the comparison: "Remote, 東京" looks like "Remote".
  const besideRemote = placeBesideRemote(trimmed);
  if (exactMatch && !(exactMatch.name === WORLDWIDE && besideRemote)) {
    return { name: exactMatch.name, geoId: exactMatch.geo_id, isPreset: true };
  }

  // 2. Whole-word phrase match for longer aliases / preset names (e.g. "London, UK" -> UK,
  //    "Bangalore, India" -> Bengaluru). Short aliases (<= 3 chars: "in", "ca", "us", "my")
  //    only ever match exactly: as substrings they turned "Austin" or "Berlin" into India and
  //    "San Francisco, CA" into Canada. A fuzzy match never overrides a Geo ID the user
  //    already chose (e.g. "London, Ontario" with its own Geo ID). Only the part before the first
  //    comma counts, so "Osaka, Japan" stays Osaka instead of becoming all of Japan. The rest can
  //    still rule a match out: "London, Ontario" isn't in the UK.
  //    Worldwide is only for a text that names no place: "Remote, Canada" is Canada.
  const mainPart = normalizeLocationText(trimmed.split(",")[0]) || normalized;
  if (!hasTrustedExistingGeoId) {
    if (besideRemote !== null) return resolveGeoLocation(besideRemote || WORLDWIDE);

    const phraseMatch = PRESET_GEO_LOCATIONS.find(
      (p) =>
        p.name !== WORLDWIDE &&
        [p.name, p.country, ...(p.aliases || [])].some((candidate) => {
          const phrase = normalizeLocationText(candidate);
          return phrase.length >= 4 && namesPlace(mainPart, phrase);
        }) && !isInAnotherCountry(trimmed, p)
    );
    if (phraseMatch) {
      return { name: phraseMatch.name, geoId: phraseMatch.geo_id, isPreset: true };
    }
  }

  // 4. Custom Location Handling
  const isSingapore = lower.includes("singapore") || lower === "sg";
  const strGeoId = strExistingGeoId;

  // Guard against stale Singapore Geo ID when location is non-Singapore
  if (!isSingapore && strGeoId === SINGAPORE_GEO_ID) {
    return { name: trimmed, geoId: "", isPreset: false };
  }

  // The same for the Geo ID of any other place in the list, such as the UK's for "London, Ontario"
  // or the United States' for "South America"
  const presetOfGeoId = PRESET_GEO_LOCATIONS.find((p) => p.geo_id === strGeoId);
  if (presetOfGeoId && (withoutRegions(mainPart) !== mainPart || isInAnotherCountry(trimmed, presetOfGeoId))) {
    return { name: trimmed, geoId: "", isPreset: false };
  }

  return {
    name: trimmed,
    geoId: strGeoId,
    isPreset: false,
  };
}

/** What the place picker offers for a typed text. `typed` is the text itself, when it isn't a place in the list. */
export interface PlaceOptions {
  /** Places with a word that starts with the text, as when half of a name is typed. Best first: India before Delhi for "India". */
  completions: GeoLocationItem[];
  typed: string | null;
  /** Places the text mentions, such as the United Kingdom for "London, Ontario". */
  mentioned: GeoLocationItem[];
}

/**
 * Places to offer for a typed text, best first: completions, typed, mentioned. Short aliases ("in",
 * "us") never match inside a word: they offered India for "Berlin".
 */
export function placeOptions(locations: GeoLocationItem[], text: string): PlaceOptions {
  const whole = text.trim().replace(/\s+/g, " ");
  // "Remote, Can" offers what "Can" does.
  const typed = placeBesideRemote(whole) || whole;
  const query = normalizeLocationText(typed);
  // Text in another script has no letters left to compare, but is still a place.
  if (!query) return { completions: typed ? [] : locations, typed: typed || null, mentioned: [] };

  const namesOf = (l: GeoLocationItem) => [l.name, l.country, ...(l.aliases ?? [])].map(normalizeLocationText);
  const startsWord = (name: string) => ` ${name}`.includes(` ${query}`);
  /** 0 is best: the whole name, a whole alias, part of the name, part of an alias, only the country. */
  const rank = (l: GeoLocationItem) => {
    const name = normalizeLocationText(l.name);
    const aliases = (l.aliases ?? []).map(normalizeLocationText);
    const fits = [name === query, aliases.includes(query), startsWord(name), aliases.some(startsWord)].indexOf(true);
    return fits === -1 ? 4 : fits;
  };
  // Places that fit equally well keep their order.
  const completions = locations.filter((l) => namesOf(l).some(startsWord)).sort((a, b) => rank(a) - rank(b));
  const mentionable = withoutRegions(normalizeLocationText(whole));
  const mentioned = locations.filter(
    (l) => !completions.includes(l) && namesOf(l).some((name) => name.length >= 4 && containsWholePhrase(mentionable, name))
  );
  const known = resolveGeoLocation(typed).isPreset || locations.some((l) => normalizeLocationText(l.name) === query);
  return { completions, typed: known ? null : typed, mentioned };
}
