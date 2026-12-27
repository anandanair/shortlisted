import { PRESET_GEO_LOCATIONS } from "../setup/geoLocations";

/**
 * One key for a company, however its name is spelled: "Acme Pte. Ltd." and "Acme" are the same.
 * Only used to find duplicates. It is careful, because a wrong match hides a job: "Group",
 * "Holdings" and a country without brackets stay, since those can be other companies.
 */

/** Legal forms at the end of a name, after punctuation is gone ("S.A." is "sa", "A/S" is "a s"). */
const LEGAL_FORM = new RegExp(
  `^(.+?) (?:${[
    "(?:pte|private|pvt|pty|proprietary) (?:ltd|limited)",
    "ltd|limited|pte|pvt|inc|incorporated|llc|llp|corp|corporation|plc",
    "and co|co|company",
    "sdn bhd|bhd|berhad",
    "gmbh|mbh|ag|kg|ug|ab|a s|asa|aps|oy|oyj|bv|nv|sa|sas|sarl|srl|kk",
  ].join("|")})$`
);

const COUNTRIES = [...new Set(PRESET_GEO_LOCATIONS.map((p) => p.country.toLowerCase())), "s", "sg", "m", "uk", "us", "usa", "uae"];
const COUNTRY_IN_BRACKETS = new RegExp(`\\(\\s*(?:${COUNTRIES.join("|")})\\s*\\)`, "g");

export function companyKey(name: string): string {
  const plain = name.normalize("NFKC").trim().toLowerCase();
  let key = plain
    .replace(COUNTRY_IN_BRACKETS, " ")
    .replace(/[.'’]/g, "")
    .replace(/&/g, " and ")
    // Letters and digits of every script stay, and so do "C++" and "C#".
    .replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ")
    .trim();
  for (let match = LEGAL_FORM.exec(key); match; match = LEGAL_FORM.exec(key)) key = match[1];
  return key || plain;
}
