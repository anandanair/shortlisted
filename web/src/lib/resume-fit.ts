import type { ResumeThemeConfig } from "@/types";
import { computeAutoFitThemeForOnePage } from "@/lib/resume-sections";
import { normalizeThemeConfig } from "@/lib/resume-theme-utils";

/** More steps than any design needs to reach its tightest layout. */
const MAX_STEPS = 12;

/**
 * The tightest layout "Fit to 1 page" may use, still easy to read. It also shrinks the
 * name and headings, which the steps before it leave alone. Never makes anything bigger.
 */
export function tightestTheme(theme: ResumeThemeConfig): ResumeThemeConfig {
  const now = normalizeThemeConfig(theme);
  return {
    ...theme,
    preset: "custom",
    typography: {
      ...theme.typography,
      fontSizeScale: "compact",
      lineSpacing: "tight",
      bodySizePt: Math.min(now.sizes.body, 8.6),
      nameSizePt: Math.min(now.sizes.name, 20),
      headingSizePt: Math.min(now.sizes.heading, 10),
      lineHeight: Math.min(now.lineHeight, 1.1),
    },
    layout: {
      ...theme.layout,
      margins: "compact",
      marginTopPt: Math.min(now.margins.top, 23.4),
      marginBottomPt: Math.min(now.margins.bottom, 23.4),
      marginLeftPt: Math.min(now.margins.left, 27),
      marginRightPt: Math.min(now.margins.right, 27),
      sectionGapPt: Math.min(now.sectionGapPt, 5),
      entryGapPt: Math.min(now.entryGapPt, 4),
      bulletGapPt: Math.min(now.bulletGapPt, 0.5),
    },
  };
}

/**
 * Tightens the design step by step until the PDF has one page, and returns the first
 * design that fits. Returns null when even the tightest one needs more pages.
 * `countPages` makes the real PDF, so the answer matches the preview and the download.
 */
export async function fitThemeToOnePage(
  theme: ResumeThemeConfig,
  countPages: (theme: ResumeThemeConfig) => Promise<number>
): Promise<ResumeThemeConfig | null> {
  let current = theme;
  for (let step = 0; step < MAX_STEPS; step++) {
    const { nextTheme, changed } = computeAutoFitThemeForOnePage(current);
    if (!changed) break;
    current = nextTheme;
    if ((await countPages(current)) === 1) return current;
  }
  const tightest = tightestTheme(current);
  return (await countPages(tightest)) === 1 ? tightest : null;
}
