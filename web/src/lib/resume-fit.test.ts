import { describe, expect, it } from "vitest";
import { buildBaseResume } from "@/lib/demo/fixture/persona";
import { buildPdfBufferWithMeta, type ResumeInput } from "@/lib/pdf";
import { fitThemeToOnePage, tightestTheme } from "@/lib/resume-fit";
import { DEFAULT_THEME_CONFIG, RESUME_PRESETS } from "@/lib/resume-presets";
import { normalizeThemeConfig } from "@/lib/resume-theme-utils";
import type { ResumeThemeConfig } from "@/types";

const demo = buildBaseResume("2026-06-01T00:00:00Z") as ResumeInput;
const pagesOf = (resume: ResumeInput) => async (theme: ResumeThemeConfig) =>
  (await buildPdfBufferWithMeta(resume, theme)).pageCount;

describe("fitThemeToOnePage", () => {
  it("fits the demo resume with the default design, which has two pages before", async () => {
    const count = pagesOf(demo);
    expect(await count(DEFAULT_THEME_CONFIG)).toBe(2);
    const fitted = await fitThemeToOnePage(DEFAULT_THEME_CONFIG, count);
    expect(fitted).not.toBeNull();
    expect(await count(fitted!)).toBe(1);
  });

  it.each(RESUME_PRESETS.map((p) => [p.id, p.config] as const))(
    "never says %s fits when the PDF has more pages",
    async (_id, config) => {
      const count = pagesOf(demo);
      const fitted = await fitThemeToOnePage(config, count);
      if (fitted) expect(await count(fitted)).toBe(1);
      else expect(await count(tightestTheme(config))).toBeGreaterThan(1);
    }
  );

  it("returns null when the resume is too long for one page", async () => {
    const long = { ...demo, experience: Array.from({ length: 6 }, () => demo.experience).flat() };
    expect(await fitThemeToOnePage(DEFAULT_THEME_CONFIG, pagesOf(long))).toBeNull();
  });

  it("never widens a margin that is already narrow", async () => {
    const theme: ResumeThemeConfig = {
      ...DEFAULT_THEME_CONFIG,
      layout: { ...DEFAULT_THEME_CONFIG.layout, marginTopPt: 21.6, marginBottomPt: 21.6, marginLeftPt: 21.6, marginRightPt: 60 },
    };
    const tried: ResumeThemeConfig[] = [];
    await fitThemeToOnePage(theme, async (next) => {
      tried.push(next);
      return 2;
    });
    for (const next of tried) {
      expect(normalizeThemeConfig(next).margins).toMatchObject({ top: 21.6, bottom: 21.6, left: 21.6 });
    }
    expect(normalizeThemeConfig(tried.at(-1)!).margins.right).toBe(27);
  });

  it("stops at the first design that fits", async () => {
    const tried: ResumeThemeConfig[] = [];
    const fitted = await fitThemeToOnePage(DEFAULT_THEME_CONFIG, async (theme) => {
      tried.push(theme);
      return tried.length === 2 ? 1 : 2;
    });
    expect(tried).toHaveLength(2);
    expect(fitted).toBe(tried[1]);
  });
});

describe("tightestTheme", () => {
  it("never makes a design bigger than it was", () => {
    const small: ResumeThemeConfig = {
      ...DEFAULT_THEME_CONFIG,
      typography: { ...DEFAULT_THEME_CONFIG.typography, bodySizePt: 8.5, nameSizePt: 18, headingSizePt: 9.5, lineHeight: 1.05 },
      layout: {
        ...DEFAULT_THEME_CONFIG.layout,
        marginTopPt: 21.6,
        marginBottomPt: 21.6,
        marginLeftPt: 21.6,
        marginRightPt: 21.6,
        sectionGapPt: 4,
        entryGapPt: 2,
        bulletGapPt: 0,
      },
    };
    const before = normalizeThemeConfig(small);
    const after = normalizeThemeConfig(tightestTheme(small));
    expect(after.sizes).toEqual(before.sizes);
    expect(after.margins).toEqual(before.margins);
    expect([after.lineHeight, after.sectionGapPt, after.entryGapPt, after.bulletGapPt]).toEqual([1.05, 4, 2, 0]);
  });
});
