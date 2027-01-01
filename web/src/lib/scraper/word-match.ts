/** Writing where words follow each other without spaces, or often do: a neighbouring letter says nothing there. */
const UNSPACED = ["Han", "Hiragana", "Katakana", "Hangul", "Thai", "Lao", "Khmer", "Myanmar"].map((s) => `\\p{scx=${s}}`).join("");
const WORD_CHAR = `(?![${UNSPACED}])[\\p{L}\\p{M}\\p{N}]`;
const STARTS_WITH_WORD_CHAR = new RegExp(`^${WORD_CHAR}`, "u");
const ENDS_WITH_WORD_CHAR = new RegExp(`${WORD_CHAR}$`, "u");

/**
 * Whether `needle` is in `haystack` as whole words, so "ai" doesn't match "maintenance" and "r" doesn't
 * match "réception". "++" and "#" belong to the name before them: "c" doesn't match "c++" or "c#".
 */
export function hasWordBoundaryMatch(haystack: string, needle: string): boolean {
  const word = needle.trim().normalize("NFC");
  if (!word) return false;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A needle that starts or ends with a sign (.NET, C++) has no boundary on that side
  const prefix = STARTS_WITH_WORD_CHAR.test(word) ? `(?<!${WORD_CHAR})` : "";
  const suffix = ENDS_WITH_WORD_CHAR.test(word) ? `(?!${WORD_CHAR}|\\+\\+|#)` : "";
  return new RegExp(`${prefix}${escaped}${suffix}`, "iu").test(haystack.normalize("NFC"));
}
