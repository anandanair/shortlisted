import type {
  BulletSymbolOption,
  ContactSeparatorOption,
  DatePlacementOption,
  DateSeparatorOption,
  DividerStyleOption,
  EntryHeaderLayoutOption,
  FontFamilyOption,
  HeadingCaseOption,
  HeadingStyleOption,
  HeaderStyleOption,
  MarginsOption,
  NameCaseOption,
  PageSizeOption,
  ResumeThemeConfig,
  SkillsLayoutOption,
  SkillsSeparatorOption,
} from "@/types";
import { resolveEffectiveFont } from "@/lib/resume-fonts";

export interface PageDimensions {
  width: number;
  height: number;
  label: string;
}

export const PAGE_DIMENSIONS: Record<PageSizeOption, PageDimensions> = {
  letter: { width: 612, height: 792, label: "US Letter" },
  a4: { width: 595.28, height: 841.89, label: "A4" },
};

export function getPageDimensions(pageSize?: PageSizeOption): PageDimensions {
  return pageSize === "a4" ? PAGE_DIMENSIONS.a4 : PAGE_DIMENSIONS.letter;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function ptToInches(pt: number): string {
  return `${(pt / 72).toFixed(2)}″`;
}

export interface PresetScaleNumbers {
  name: number;
  heading: number;
  jobTitle: number;
  body: number;
  contact: number;
  meta: number;
}

export function getPresetFontNumbers(scale?: string): PresetScaleNumbers {
  if (scale === "compact") {
    return {
      name: 22,
      heading: 10.5,
      jobTitle: 10.5,
      body: 9,
      contact: 8.5,
      meta: 8,
    };
  }
  if (scale === "spacious") {
    return {
      name: 26,
      heading: 12.5,
      jobTitle: 12,
      body: 10,
      contact: 9.5,
      meta: 9,
    };
  }
  return {
    name: 24,
    heading: 11.5,
    jobTitle: 11.5,
    body: 9.5,
    contact: 9,
    meta: 8.5,
  };
}

export function getPresetLineHeight(lineSpacing?: string): number {
  if (lineSpacing === "tight") return 1.12;
  if (lineSpacing === "relaxed") return 1.32;
  return 1.21;
}

export function getPresetMargins(margins?: MarginsOption): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  if (margins === "compact") {
    return { top: 25.2, bottom: 25.2, left: 28.8, right: 28.8 };
  }
  if (margins === "wide") {
    return { top: 43.2, bottom: 43.2, left: 43.2, right: 43.2 };
  }
  return { top: 32.4, bottom: 32.4, left: 36, right: 36 };
}

export interface ResolvedThemeConfig {
  preset: string;
  bodyFont: FontFamilyOption;
  headingFont: FontFamilyOption;
  headingCase: HeadingCaseOption;
  nameCase: NameCaseOption;
  lineHeight: number;
  lineGap: number;
  sizes: PresetScaleNumbers;
  colors: {
    primary: string;
    secondary: string;
    text: string;
    light: string;
    divider: string;
  };
  pageSize: PageSizeOption;
  pageDimensions: PageDimensions;
  headerStyle: HeaderStyleOption;
  showHeaderDivider: boolean;
  contactSeparator: ContactSeparatorOption;
  headingStyle: HeadingStyleOption;
  showDividers: boolean;
  dividerThickness: number;
  dividerStyle: DividerStyleOption;
  skillsLayout: SkillsLayoutOption;
  skillsSeparator: SkillsSeparatorOption;
  margins: { top: number; bottom: number; left: number; right: number };
  sectionGapPt: number;
  entryGapPt: number;
  bulletGapPt: number;
  bulletSymbol: BulletSymbolOption;
  entryHeaderLayout: EntryHeaderLayoutOption;
  datePlacement: DatePlacementOption;
  dateSeparator: DateSeparatorOption;
  showTechnologiesLabel: boolean;
  raw: ResumeThemeConfig;
}

const VALID_HEADING_STYLES = new Set<HeadingStyleOption>([
  "underline",
  "top_bottom_rule",
  "short_accent_rule",
  "double_rule",
  "left_bar",
  "shaded_pill",
  "borderless",
]);

const VALID_SKILLS_LAYOUTS = new Set<SkillsLayoutOption>([
  "grid_3col",
  "grid_2col",
  "inline_wrap",
  "chips",
]);

const VALID_DIVIDER_STYLES = new Set<DividerStyleOption>([
  "solid",
  "dashed",
  "dotted",
]);

const VALID_BULLETS = new Set<BulletSymbolOption>(["•", "–", "▪", "▸"]);
const VALID_ENTRY_LAYOUTS = new Set<EntryHeaderLayoutOption>([
  "title_first",
  "company_first",
  "compact_inline",
]);
const VALID_DATE_PLACEMENTS = new Set<DatePlacementOption>(["right", "inline"]);
const VALID_DATE_SEPARATORS = new Set<DateSeparatorOption>(["–", "-", "to"]);
const VALID_CONTACT_SEPARATORS = new Set<ContactSeparatorOption>([
  "|",
  "•",
  "·",
]);
const VALID_SKILLS_SEPARATORS = new Set<SkillsSeparatorOption>(["•", ",", "|"]);
const VALID_HEADING_CASES = new Set<HeadingCaseOption>([
  "uppercase",
  "title",
  "small_caps",
]);
const VALID_NAME_CASES = new Set<NameCaseOption>(["uppercase", "title"]);

function safeHex(val: string | undefined, fallback: string): string {
  if (!val) return fallback;
  const trimmed = val.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) return trimmed;
  return fallback;
}

/**
 * Single source of truth for normalizing any partial, legacy, or modern
 * ResumeThemeConfig into safe, bounded values used by PDFKit and the UI.
 */
export function normalizeThemeConfig(
  rawInput?: Partial<ResumeThemeConfig> | null
): ResolvedThemeConfig {
  const typography = rawInput?.typography || {
    fontFamily: "Helvetica" as FontFamilyOption,
    fontSizeScale: "normal" as const,
    lineSpacing: "normal" as const,
  };
  const colors = rawInput?.colors || {
    primary: "#000000",
    secondary: "#262626",
    text: "#171717",
    light: "#525252",
    divider: "#000000",
  };
  const layout: Partial<ResumeThemeConfig["layout"]> = rawInput?.layout || {};

  const bodyFont = resolveEffectiveFont({ typography }, "body");
  const headingFont = resolveEffectiveFont({ typography }, "heading");

  const presetSizes = getPresetFontNumbers(typography.fontSizeScale);
  const bodySize =
    typography.bodySizePt !== undefined
      ? clampNumber(typography.bodySizePt, 8.5, 11)
      : presetSizes.body;
  const nameSize =
    typography.nameSizePt !== undefined
      ? clampNumber(typography.nameSizePt, 18, 30)
      : presetSizes.name;
  const headingSize =
    typography.headingSizePt !== undefined
      ? clampNumber(typography.headingSizePt, 9.5, 14)
      : typography.bodySizePt !== undefined
      ? clampNumber(bodySize + 1.5, 9.5, 14)
      : presetSizes.heading;
  const jobTitleSize =
    typography.bodySizePt !== undefined
      ? clampNumber(bodySize + 1, 9.5, 13)
      : presetSizes.jobTitle;
  const contactSize =
    typography.bodySizePt !== undefined
      ? clampNumber(bodySize - 0.5, 7.5, 10.5)
      : presetSizes.contact;
  const metaSize =
    typography.bodySizePt !== undefined
      ? clampNumber(bodySize - 1, 7, 10)
      : presetSizes.meta;

  const lineHeight =
    typography.lineHeight !== undefined
      ? clampNumber(typography.lineHeight, 1.05, 1.5)
      : getPresetLineHeight(typography.lineSpacing);
  const lineGap = Math.max(0.5, Number(((lineHeight - 1) * bodySize).toFixed(2)));

  const presetMargins = getPresetMargins(layout.margins);
  const margins = {
    top:
      layout.marginTopPt !== undefined
        ? clampNumber(layout.marginTopPt, 21.6, 72)
        : presetMargins.top,
    bottom:
      layout.marginBottomPt !== undefined
        ? clampNumber(layout.marginBottomPt, 21.6, 72)
        : presetMargins.bottom,
    left:
      layout.marginLeftPt !== undefined
        ? clampNumber(layout.marginLeftPt, 21.6, 72)
        : presetMargins.left,
    right:
      layout.marginRightPt !== undefined
        ? clampNumber(layout.marginRightPt, 21.6, 72)
        : presetMargins.right,
  };

  const pageSize: PageSizeOption = layout.pageSize === "a4" ? "a4" : "letter";
  const pageDimensions = getPageDimensions(pageSize);

  const headerStyle: HeaderStyleOption =
    layout.headerStyle === "stacked_left" ||
    layout.headerStyle === "stacked_center" ||
    layout.headerStyle === "split_twocol"
      ? layout.headerStyle
      : layout.headerAlignment === "center"
      ? "stacked_center"
      : "stacked_left";

  const headingStyle: HeadingStyleOption =
    layout.headingStyle && VALID_HEADING_STYLES.has(layout.headingStyle)
      ? layout.headingStyle
      : "underline";

  const skillsLayout: SkillsLayoutOption =
    layout.skillsLayout && VALID_SKILLS_LAYOUTS.has(layout.skillsLayout)
      ? layout.skillsLayout
      : "grid_3col";

  const dividerStyle: DividerStyleOption =
    layout.dividerStyle && VALID_DIVIDER_STYLES.has(layout.dividerStyle)
      ? layout.dividerStyle
      : "solid";

  const dividerThickness =
    layout.dividerThickness !== undefined
      ? clampNumber(layout.dividerThickness, 0.5, 2.5)
      : 1;

  const headingCase: HeadingCaseOption =
    typography.headingCase && VALID_HEADING_CASES.has(typography.headingCase)
      ? typography.headingCase
      : "uppercase";

  const nameCase: NameCaseOption =
    typography.nameCase && VALID_NAME_CASES.has(typography.nameCase)
      ? typography.nameCase
      : "uppercase";

  const sectionGapPt =
    layout.sectionGapPt !== undefined
      ? clampNumber(layout.sectionGapPt, 4, 20)
      : 10;
  const entryGapPt =
    layout.entryGapPt !== undefined
      ? clampNumber(layout.entryGapPt, 2, 16)
      : 8;
  const bulletGapPt =
    layout.bulletGapPt !== undefined
      ? clampNumber(layout.bulletGapPt, 0, 8)
      : 2;

  const bulletSymbol: BulletSymbolOption =
    layout.bulletSymbol && VALID_BULLETS.has(layout.bulletSymbol)
      ? layout.bulletSymbol
      : "•";
  const entryHeaderLayout: EntryHeaderLayoutOption =
    layout.entryHeaderLayout && VALID_ENTRY_LAYOUTS.has(layout.entryHeaderLayout)
      ? layout.entryHeaderLayout
      : "title_first";
  const datePlacement: DatePlacementOption =
    layout.datePlacement && VALID_DATE_PLACEMENTS.has(layout.datePlacement)
      ? layout.datePlacement
      : "right";
  const dateSeparator: DateSeparatorOption =
    layout.dateSeparator && VALID_DATE_SEPARATORS.has(layout.dateSeparator)
      ? layout.dateSeparator
      : "-";
  const contactSeparator: ContactSeparatorOption =
    layout.contactSeparator &&
    VALID_CONTACT_SEPARATORS.has(layout.contactSeparator)
      ? layout.contactSeparator
      : "|";
  const skillsSeparator: SkillsSeparatorOption =
    layout.skillsSeparator && VALID_SKILLS_SEPARATORS.has(layout.skillsSeparator)
      ? layout.skillsSeparator
      : "•";

  const safeColors = {
    primary: safeHex(colors.primary, "#000000"),
    secondary: safeHex(colors.secondary, "#262626"),
    text: safeHex(colors.text, "#171717"),
    light: safeHex(colors.light, "#525252"),
    divider: safeHex(colors.divider, safeHex(colors.primary, "#000000")),
  };

  return {
    preset: rawInput?.preset || "pure_monochrome",
    bodyFont,
    headingFont,
    headingCase,
    nameCase,
    lineHeight,
    lineGap,
    sizes: {
      name: nameSize,
      heading: headingSize,
      jobTitle: jobTitleSize,
      body: bodySize,
      contact: contactSize,
      meta: metaSize,
    },
    colors: safeColors,
    pageSize,
    pageDimensions,
    headerStyle,
    showHeaderDivider: Boolean(layout.showHeaderDivider),
    contactSeparator,
    headingStyle,
    showDividers: layout.showDividers !== false,
    dividerThickness,
    dividerStyle,
    skillsLayout,
    skillsSeparator,
    margins,
    sectionGapPt,
    entryGapPt,
    bulletGapPt,
    bulletSymbol,
    entryHeaderLayout,
    datePlacement,
    dateSeparator,
    showTechnologiesLabel: layout.showTechnologiesLabel !== false,
    raw: {
      preset: rawInput?.preset || "pure_monochrome",
      typography: {
        ...typography,
        fontFamily: bodyFont,
      },
      colors: {
        ...colors,
        ...safeColors,
      },
      layout: {
        headerAlignment:
          headerStyle === "stacked_center" ? "center" : "left",
        showDividers: layout.showDividers !== false,
        dividerThickness,
        skillsLayout,
        margins: layout.margins || "normal",
        sectionOrder: layout.sectionOrder || [
          "summary",
          "skills",
          "experience",
          "education",
          "projects",
          "certifications",
          "languages",
        ],
        ...layout,
      },
    },
  };
}

export function applyHeadingCase(
  text: string,
  headingCase: HeadingCaseOption
): string {
  if (headingCase === "title") {
    return text
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return text.toUpperCase();
}

export function applyNameCase(text: string, nameCase: NameCaseOption): string {
  if (nameCase === "title") {
    // Only title-case when input looks all-caps; otherwise preserve user's casing (e.g. McDonald)
    if (text === text.toUpperCase() && text !== text.toLowerCase()) {
      return text
        .toLowerCase()
        .replace(/\b([a-z])/g, (m) => m.toUpperCase());
    }
    return text;
  }
  return text.toUpperCase();
}

export interface ColorSwatch {
  id: string;
  label: string;
  accent: string;
  secondary: string;
  text: string;
  light: string;
  divider: string;
}

export const CURATED_COLOR_SWATCHES: ColorSwatch[] = [
  {
    id: "noir",
    label: "Noir",
    accent: "#000000",
    secondary: "#262626",
    text: "#171717",
    light: "#525252",
    divider: "#000000",
  },
  {
    id: "slate",
    label: "Slate",
    accent: "#0F172A",
    secondary: "#334155",
    text: "#1E293B",
    light: "#526277",
    divider: "#0F172A",
  },
  {
    id: "charcoal",
    label: "Charcoal",
    accent: "#1C1917",
    secondary: "#44403C",
    text: "#1C1917",
    light: "#57534E",
    divider: "#78716C",
  },
  {
    id: "navy",
    label: "Navy",
    accent: "#1E3A8A",
    secondary: "#334155",
    text: "#1E293B",
    light: "#526277",
    divider: "#1E3A8A",
  },
  {
    id: "steel",
    label: "Steel Blue",
    accent: "#1D4ED8",
    secondary: "#334155",
    text: "#1F2937",
    light: "#526071",
    divider: "#CBD5E1",
  },
  {
    id: "forest",
    label: "Forest",
    accent: "#065F46",
    secondary: "#1E293B",
    text: "#111827",
    light: "#52525B",
    divider: "#065F46",
  },
  {
    id: "burgundy",
    label: "Burgundy",
    accent: "#7F1D1D",
    secondary: "#374151",
    text: "#1F2937",
    light: "#57534E",
    divider: "#7F1D1D",
  },
  {
    id: "graphite",
    label: "Graphite",
    accent: "#374151",
    secondary: "#4B5563",
    text: "#111827",
    light: "#6B7280",
    divider: "#9CA3AF",
  },
];

/**
 * Derives a harmonious, readable 5-color palette from a single accent hex.
 */
export function applyAccentColor(
  theme: ResumeThemeConfig,
  accentHex: string
): ResumeThemeConfig {
  const safe = safeHex(accentHex, "#000000");
  const isPureBlack = safe.toLowerCase() === "#000000";
  return {
    ...theme,
    preset: "custom",
    colors: {
      primary: safe,
      secondary: isPureBlack ? "#262626" : "#334155",
      text: isPureBlack ? "#171717" : "#1E293B",
      light: "#525252",
      divider: safe,
      colorMode: "accent",
    },
  };
}

// --- WCAG Contrast & Grayscale ATS Health Check ---

function expandHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = expandHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatioOnWhite(hex: string): number {
  const valid = safeHex(hex, "#000000");
  const lum = relativeLuminance(valid);
  // White has relative luminance 1.0
  return (1.05) / (lum + 0.05);
}

export interface AtsWarning {
  field: "primary" | "secondary" | "text" | "light";
  ratio: number;
  message: string;
}

export interface AtsHealthReport {
  status: "great" | "check";
  warnings: AtsWarning[];
}

/**
 * Evaluates color legibility for both screens and black-and-white ATS/printer output.
 * Non-blocking advisory only.
 */
export function evaluateThemeAtsHealth(
  theme: ResumeThemeConfig
): AtsHealthReport {
  const warnings: AtsWarning[] = [];

  const textRatio = contrastRatioOnWhite(theme.colors.text);
  if (textRatio < 4.5) {
    warnings.push({
      field: "text",
      ratio: Number(textRatio.toFixed(1)),
      message: `Body text contrast is low (${textRatio.toFixed(1)}:1). Darken it for easy reading.`,
    });
  }

  const primaryRatio = contrastRatioOnWhite(theme.colors.primary);
  if (primaryRatio < 3.0) {
    warnings.push({
      field: "primary",
      ratio: Number(primaryRatio.toFixed(1)),
      message: `Heading/name accent is faint (${primaryRatio.toFixed(1)}:1) and may wash out when printed in grayscale.`,
    });
  }

  const secondaryRatio = contrastRatioOnWhite(theme.colors.secondary);
  if (secondaryRatio < 3.5) {
    warnings.push({
      field: "secondary",
      ratio: Number(secondaryRatio.toFixed(1)),
      message: `Subtitle color is light (${secondaryRatio.toFixed(1)}:1). Consider a darker gray.`,
    });
  }

  const lightRatio = contrastRatioOnWhite(theme.colors.light);
  if (lightRatio < 3.0) {
    warnings.push({
      field: "light",
      ratio: Number(lightRatio.toFixed(1)),
      message: `Dates/muted text is very faint (${lightRatio.toFixed(1)}:1).`,
    });
  }

  return {
    status: warnings.length === 0 ? "great" : "check",
    warnings,
  };
}
