import type { FontFamilyOption, ResumeThemeConfig } from "@/types";

export interface FontFileSet {
  regular: string;
  bold: string;
  italic: string;
  boldItalic: string;
}

export interface ResumeFontMeta {
  id: FontFamilyOption;
  label: string;
  category: "sans" | "serif" | "mono";
  description: string;
  cssFamily: string;
  isBuiltin: boolean;
  /** Relative path under web/public/fonts/ for bundled static TTFs. */
  dir?: string;
  files?: FontFileSet;
  /** Built-in PDFKit fallback if a custom font file is unavailable at runtime. */
  fallbackBuiltin: "Helvetica" | "Times-Roman" | "Courier";
}

export const RESUME_FONTS: ResumeFontMeta[] = [
  {
    id: "Helvetica",
    label: "Helvetica / Arial",
    category: "sans",
    description: "Built-in universal sans-serif",
    cssFamily: "Helvetica, Arial, ui-sans-serif, system-ui, sans-serif",
    isBuiltin: true,
    fallbackBuiltin: "Helvetica",
  },
  {
    id: "Inter",
    label: "Inter",
    category: "sans",
    description: "Crisp modern tech sans",
    cssFamily: "'ResumeInter', Helvetica, Arial, sans-serif",
    isBuiltin: false,
    dir: "inter",
    files: {
      regular: "regular.ttf",
      bold: "bold.ttf",
      italic: "italic.ttf",
      boldItalic: "bold-italic.ttf",
    },
    fallbackBuiltin: "Helvetica",
  },
  {
    id: "Lato",
    label: "Lato",
    category: "sans",
    description: "Warm, balanced executive sans",
    cssFamily: "'ResumeLato', Helvetica, Arial, sans-serif",
    isBuiltin: false,
    dir: "lato",
    files: {
      regular: "regular.ttf",
      bold: "bold.ttf",
      italic: "italic.ttf",
      boldItalic: "bold-italic.ttf",
    },
    fallbackBuiltin: "Helvetica",
  },
  {
    id: "Source-Sans-3",
    label: "Source Sans 3",
    category: "sans",
    description: "Readable humanist corporate sans",
    cssFamily: "'ResumeSourceSans3', Helvetica, Arial, sans-serif",
    isBuiltin: false,
    dir: "source-sans-3",
    files: {
      regular: "regular.ttf",
      bold: "bold.ttf",
      italic: "italic.ttf",
      boldItalic: "bold-italic.ttf",
    },
    fallbackBuiltin: "Helvetica",
  },
  {
    id: "Roboto",
    label: "Roboto",
    category: "sans",
    description: "Compact geometric sans",
    cssFamily: "'ResumeRoboto', Helvetica, Arial, sans-serif",
    isBuiltin: false,
    dir: "roboto",
    files: {
      regular: "regular.ttf",
      bold: "bold.ttf",
      italic: "italic.ttf",
      boldItalic: "bold-italic.ttf",
    },
    fallbackBuiltin: "Helvetica",
  },
  {
    id: "Times-Roman",
    label: "Times New Roman",
    category: "serif",
    description: "Built-in classic serif",
    cssFamily: "'Times New Roman', Times, Georgia, serif",
    isBuiltin: true,
    fallbackBuiltin: "Times-Roman",
  },
  {
    id: "EB-Garamond",
    label: "EB Garamond",
    category: "serif",
    description: "Refined Wall Street & academic serif",
    cssFamily: "'ResumeEBGaramond', Georgia, 'Times New Roman', serif",
    isBuiltin: false,
    dir: "eb-garamond",
    files: {
      regular: "regular.ttf",
      bold: "bold.ttf",
      italic: "italic.ttf",
      boldItalic: "bold-italic.ttf",
    },
    fallbackBuiltin: "Times-Roman",
  },
  {
    id: "Lora",
    label: "Lora",
    category: "serif",
    description: "Contemporary editorial serif",
    cssFamily: "'ResumeLora', Georgia, 'Times New Roman', serif",
    isBuiltin: false,
    dir: "lora",
    files: {
      regular: "regular.ttf",
      bold: "bold.ttf",
      italic: "italic.ttf",
      boldItalic: "bold-italic.ttf",
    },
    fallbackBuiltin: "Times-Roman",
  },
  {
    id: "Libre-Baskerville",
    label: "Libre Baskerville",
    category: "serif",
    description: "Authoritative book & leadership serif",
    cssFamily: "'ResumeLibreBaskerville', Georgia, 'Times New Roman', serif",
    isBuiltin: false,
    dir: "libre-baskerville",
    files: {
      regular: "regular.ttf",
      bold: "bold.ttf",
      italic: "italic.ttf",
      boldItalic: "bold-italic.ttf",
    },
    fallbackBuiltin: "Times-Roman",
  },
  {
    id: "Courier",
    label: "Courier",
    category: "mono",
    description: "Built-in monospace",
    cssFamily: "'Courier New', Courier, monospace",
    isBuiltin: true,
    fallbackBuiltin: "Courier",
  },
];

const FONT_MAP = new Map<string, ResumeFontMeta>(
  RESUME_FONTS.map((f) => [f.id, f])
);

export function getResumeFontMeta(id?: string | null): ResumeFontMeta {
  if (id && FONT_MAP.has(id)) {
    return FONT_MAP.get(id)!;
  }
  return FONT_MAP.get("Helvetica")!;
}

export function getPreviewCssFontFamily(id?: string | null): string {
  return getResumeFontMeta(id).cssFamily;
}

export function resolveEffectiveFont(
  theme: Pick<ResumeThemeConfig, "typography">,
  role: "body" | "heading"
): FontFamilyOption {
  const body = getResumeFontMeta(theme.typography?.fontFamily).id;
  if (role === "body") return body;
  const heading = theme.typography?.headingFontFamily;
  if (!heading || heading === "same") return body;
  return getResumeFontMeta(heading).id;
}
