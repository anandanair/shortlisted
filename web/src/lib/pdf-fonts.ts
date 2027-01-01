import fs from "node:fs";
import path from "node:path";
import type { FontFamilyOption } from "@/types";
import { getResumeFontMeta } from "@/lib/resume-fonts";

const fontDirCache = { resolved: false, dir: null as string | null };
const fontBytesCache = new Map<string, Buffer>();

/**
 * Resolves `web/public/fonts` reliably across:
 * - `next dev` / `next start` with cwd = `web/`
 * - CLI workers / vitest with cwd = repo root
 * - Packaged Electron builds
 */
function findFontsRoot(): string | null {
  if (fontDirCache.resolved) return fontDirCache.dir;

  const candidates = [
    path.join(process.cwd(), "public", "fonts"),
    path.join(process.cwd(), "web", "public", "fonts"),
    path.join(__dirname, "..", "..", "public", "fonts"),
    path.join(__dirname, "..", "..", "..", "public", "fonts"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
      fontDirCache.resolved = true;
      fontDirCache.dir = candidate;
      return candidate;
    }
  }

  fontDirCache.resolved = true;
  fontDirCache.dir = null;
  return null;
}

function readFontFile(relPath: string): Buffer | null {
  if (fontBytesCache.has(relPath)) return fontBytesCache.get(relPath)!;
  const root = findFontsRoot();
  if (!root) return null;
  const fullPath = path.join(/*turbopackIgnore: true*/ root, relPath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ fullPath)) return null;
  const buf = fs.readFileSync(/*turbopackIgnore: true*/ fullPath);
  fontBytesCache.set(relPath, buf);
  return buf;
}

export interface PdfFontSet {
  regular: string;
  bold: string;
  italic: string;
  boldItalic: string;
}

function getBuiltinFontSet(
  builtin: "Helvetica" | "Times-Roman" | "Courier"
): PdfFontSet {
  if (builtin === "Times-Roman") {
    return {
      regular: "Times-Roman",
      bold: "Times-Bold",
      italic: "Times-Italic",
      boldItalic: "Times-BoldItalic",
    };
  }
  if (builtin === "Courier") {
    return {
      regular: "Courier",
      bold: "Courier-Bold",
      italic: "Courier-Oblique",
      boldItalic: "Courier-BoldOblique",
    };
  }
  return {
    regular: "Helvetica",
    bold: "Helvetica-Bold",
    italic: "Helvetica-Oblique",
    boldItalic: "Helvetica-BoldOblique",
  };
}

/** Start of the names a bundled font family is registered under. */
export function pdfFontPrefix(fontId: FontFamilyOption): string {
  return `rf_${fontId.replace(/[^a-zA-Z0-9]/g, "_")}`;
}

/**
 * Registers a resume font family (if bundled TTF) on the given PDFDocument
 * instance and returns the font names to pass to `doc.font(...)`.
 * Falls back cleanly to a built-in PDF font if any asset is missing.
 */
export function registerPdfFontFamily(
  doc: PDFKit.PDFDocument,
  fontId: FontFamilyOption
): PdfFontSet {
  const meta = getResumeFontMeta(fontId);
  if (meta.isBuiltin || !meta.dir || !meta.files) {
    return getBuiltinFontSet(meta.fallbackBuiltin);
  }

  const regularBuf = readFontFile(path.join(meta.dir, meta.files.regular));
  if (!regularBuf) {
    return getBuiltinFontSet(meta.fallbackBuiltin);
  }

  const boldBuf =
    readFontFile(path.join(meta.dir, meta.files.bold)) || regularBuf;
  const italicBuf =
    readFontFile(path.join(meta.dir, meta.files.italic)) || regularBuf;
  const boldItalicBuf =
    readFontFile(path.join(meta.dir, meta.files.boldItalic)) || boldBuf;

  const prefix = pdfFontPrefix(meta.id);
  const names: PdfFontSet = {
    regular: `${prefix}_Regular`,
    bold: `${prefix}_Bold`,
    italic: `${prefix}_Italic`,
    boldItalic: `${prefix}_BoldItalic`,
  };

  doc.registerFont(names.regular, regularBuf);
  doc.registerFont(names.bold, boldBuf);
  doc.registerFont(names.italic, italicBuf);
  doc.registerFont(names.boldItalic, boldItalicBuf);

  return names;
}
