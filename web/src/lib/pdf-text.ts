import type { ResumeFontMeta } from "@/lib/resume-fonts";
import { RESUME_FONTS } from "@/lib/resume-fonts";
import { pdfFontPrefix, registerPdfFontFamily } from "@/lib/pdf-fonts";

/** The parts of PDFKit's current font that say which characters it has. */
interface OpenedFont {
  font: {
    /** Bundled font files (fontkit). */
    hasGlyphForCodePoint?: (codePoint: number) => boolean;
    /** Fonts built into PDF (Helvetica, Times, Courier). */
    characterToGlyph?: (charCode: number) => string;
  };
}

/** Fonts to try when the chosen one lacks a character, closest look first. */
const FALLBACK_FONTS: Record<ResumeFontMeta["category"], ResumeFontMeta["id"][]> = {
  sans: ["Source-Sans-3", "Inter"],
  mono: ["Source-Sans-3", "Inter"],
  serif: ["EB-Garamond", "Source-Sans-3", "Inter"],
};

const PICTOGRAPH = /^[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\p{Co}]$/u;

/** Joins split accents and swaps invisible or special spacing characters for plain ones. */
export function normalizePdfText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u200B-\u200F\u2060\uFE00-\uFE0F\uFEFF\u20E3]/g, "")
    .replace(/[\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u2010\u2011]/g, "-");
}

/** Leaves out pictures like emoji and puts "?" in place of any other character in `missing`. */
export function replaceMissing(text: string, missing: ReadonlySet<string>): string {
  if (missing.size === 0) return text;
  let out = "";
  let dropped = false;
  for (const char of text) {
    if (missing.has(char)) {
      if (PICTOGRAPH.test(char)) dropped = true;
      else {
        out += "?";
        dropped = false;
      }
      continue;
    }
    // "done 🚀 now" becomes "done now", not "done  now".
    if (dropped && char === " " && (out === "" || out.endsWith(" "))) continue;
    dropped = false;
    out += char;
  }
  return out;
}

function categoryOf(fontName: string): ResumeFontMeta["category"] {
  const bundled = RESUME_FONTS.find((f) => !f.isBuiltin && fontName.startsWith(`${pdfFontPrefix(f.id)}_`));
  if (bundled) return bundled.category;
  if (fontName.startsWith("Times")) return "serif";
  return fontName.startsWith("Courier") ? "mono" : "sans";
}

/**
 * Makes the document print each text in a font that has its characters: the chosen font when it
 * can, else the bundled font that has the most of them. PDFKit itself prints unrelated symbols
 * for characters a font lacks. Returns the characters no font had, filled while text is drawn.
 */
export function installPdfTextFallback(doc: PDFKit.PDFDocument): Set<string> {
  const unprintable = new Set<string>();
  const original = {
    font: doc.font.bind(doc) as (...args: unknown[]) => PDFKit.PDFDocument,
    text: doc.text.bind(doc) as (...args: unknown[]) => PDFKit.PDFDocument,
    widthOfString: doc.widthOfString.bind(doc) as (...args: unknown[]) => number,
    heightOfString: doc.heightOfString.bind(doc) as (...args: unknown[]) => number,
  };
  let current = "Helvetica";

  const missingIn = (fontName: string, text: string): Set<string> => {
    original.font(fontName);
    const { font } = (doc as unknown as { _font: OpenedFont })._font;
    const missing = new Set<string>();
    for (const char of text) {
      const code = char.codePointAt(0)!;
      if (code < 0x7f) continue; // plain Latin and line breaks: in every font
      const has = font.hasGlyphForCodePoint
        ? font.hasGlyphForCodePoint(code)
        : font.characterToGlyph?.(code) !== ".notdef";
      if (!has) missing.add(char);
    }
    return missing;
  };

  /** Runs `draw` with a font that fits the text, then goes back to the chosen font. */
  const withFittingFont = <T>(raw: unknown, draw: (text: string) => T): T => {
    const text = normalizePdfText(String(raw ?? ""));
    const chosen = current;
    let best = chosen;
    let missing = missingIn(chosen, text);

    if (missing.size > 0) {
      const bold = /bold/i.test(chosen);
      const italic = /italic|oblique/i.test(chosen);
      const style = bold ? (italic ? "boldItalic" : "bold") : italic ? "italic" : "regular";
      for (const id of FALLBACK_FONTS[categoryOf(chosen)]) {
        const candidate = registerPdfFontFamily(doc, id)[style];
        const stillMissing = missingIn(candidate, text);
        if (stillMissing.size < missing.size) {
          best = candidate;
          missing = stillMissing;
        }
        if (missing.size === 0) break;
      }
      missing.forEach((char) => unprintable.add(char));
    }

    // PDFKit measures words through these same methods while it draws.
    current = best;
    original.font(best);
    try {
      return draw(replaceMissing(text, missing));
    } finally {
      current = chosen;
      original.font(chosen);
    }
  };

  Object.assign(doc, {
    font(src: unknown, ...rest: unknown[]) {
      if (typeof src === "string") current = src;
      return original.font(src, ...rest);
    },
    text: (text: unknown, ...rest: unknown[]) =>
      withFittingFont(text, (t) => original.text(t, ...rest)),
    widthOfString: (text: unknown, ...rest: unknown[]) =>
      withFittingFont(text, (t) => original.widthOfString(t, ...rest)),
    heightOfString: (text: unknown, ...rest: unknown[]) =>
      withFittingFont(text, (t) => original.heightOfString(t, ...rest)),
  });

  return unprintable;
}
