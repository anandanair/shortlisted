import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_CONFIG, RESUME_PRESETS } from "@/lib/resume-presets";
import {
  applyAccentColor,
  applyHeadingCase,
  applyNameCase,
  contrastRatioOnWhite,
  evaluateThemeAtsHealth,
  getPageDimensions,
  normalizeThemeConfig,
} from "@/lib/resume-theme-utils";
import { computeAutoFitThemeForOnePage } from "@/lib/resume-sections";
import { RESUME_FONTS, resolveEffectiveFont } from "@/lib/resume-fonts";
import type { ResumeThemeConfig } from "@/types";

describe("DEFAULT_THEME_CONFIG & RESUME_PRESETS", () => {
  it("uses polished Pure Monochrome as the default preset", () => {
    expect(DEFAULT_THEME_CONFIG.preset).toBe("pure_monochrome");
    expect(DEFAULT_THEME_CONFIG.colors.primary).toBe("#000000");
    expect(DEFAULT_THEME_CONFIG.layout.headingStyle).toBe("underline");
    expect(DEFAULT_THEME_CONFIG.layout.showDividers).toBe(true);
    expect(DEFAULT_THEME_CONFIG.typography.lineSpacing).toBe("normal");
    expect(DEFAULT_THEME_CONFIG.layout.pageSize).toBe("letter");
  });

  it("ships 9 distinct ATS templates with passing contrast health", () => {
    expect(RESUME_PRESETS.length).toBe(9);
    const ids = new Set(RESUME_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(9);

    for (const preset of RESUME_PRESETS) {
      const health = evaluateThemeAtsHealth(preset.config);
      expect(health.status, `Preset ${preset.id} should pass contrast`).toBe("great");
    }
  });
});

describe("normalizeThemeConfig", () => {
  it("normalizes legacy minimal themeConfig safely without throwing", () => {
    const legacy: Partial<ResumeThemeConfig> = {
      preset: "modern_tech",
      typography: {
        fontFamily: "Times-Roman",
        fontSizeScale: "compact",
        lineSpacing: "relaxed",
      },
      colors: {
        primary: "#1976D2",
        secondary: "#455A64",
        text: "#212121",
        light: "#757575",
        divider: "#2C3E50",
      },
      layout: {
        headerAlignment: "center",
        showDividers: true,
        dividerThickness: 1.5,
        skillsLayout: "grid_3col",
        margins: "wide",
        sectionOrder: ["summary", "experience"],
      },
    };

    const resolved = normalizeThemeConfig(legacy);
    expect(resolved.bodyFont).toBe("Times-Roman");
    expect(resolved.headingFont).toBe("Times-Roman");
    expect(resolved.headerStyle).toBe("stacked_center");
    expect(resolved.pageSize).toBe("letter");
    expect(resolved.sizes.body).toBe(9);
    expect(resolved.margins.top).toBeCloseTo(43.2, 1);
    expect(resolved.dividerStyle).toBe("solid");
    expect(resolved.bulletSymbol).toBe("•");
    expect(resolved.entryHeaderLayout).toBe("title_first");
    expect(resolved.showTechnologiesLabel).toBe(true);
  });

  it("clamps out-of-range numeric overrides into ATS-safe bounds", () => {
    const resolved = normalizeThemeConfig({
      typography: {
        fontFamily: "Inter",
        headingFontFamily: "Libre-Baskerville",
        fontSizeScale: "normal",
        lineSpacing: "normal",
        bodySizePt: 2,
        nameSizePt: 99,
        lineHeight: 5,
      },
      layout: {
        pageSize: "a4",
        headerAlignment: "left",
        showDividers: true,
        dividerThickness: 20,
        skillsLayout: "chips",
        margins: "normal",
        marginTopPt: 1,
        marginLeftPt: 200,
        sectionGapPt: -5,
        entryGapPt: 50,
        bulletGapPt: -1,
        sectionOrder: [],
      },
    });

    expect(resolved.bodyFont).toBe("Inter");
    expect(resolved.headingFont).toBe("Libre-Baskerville");
    expect(resolved.sizes.body).toBe(8.5);
    expect(resolved.sizes.name).toBe(30);
    expect(resolved.lineHeight).toBe(1.5);
    expect(resolved.pageSize).toBe("a4");
    expect(resolved.dividerThickness).toBe(2.5);
    expect(resolved.margins.top).toBe(21.6);
    expect(resolved.margins.left).toBe(72);
    expect(resolved.sectionGapPt).toBe(4);
    expect(resolved.entryGapPt).toBe(16);
    expect(resolved.bulletGapPt).toBe(0);
  });

  it("handles unknown legacy font names gracefully", () => {
    expect(
      resolveEffectiveFont(
        {
          typography: {
            fontFamily: "ComicSans" as ResumeThemeConfig["typography"]["fontFamily"],
            fontSizeScale: "normal",
            lineSpacing: "normal",
          },
        },
        "body"
      )
    ).toBe("Helvetica");
    expect(RESUME_FONTS.length).toBe(10);
  });
});

describe("page dimensions, casing, colors & ATS health", () => {
  it("returns exact point dimensions for Letter and A4", () => {
    expect(getPageDimensions("letter")).toMatchObject({ width: 612, height: 792 });
    expect(getPageDimensions("a4").width).toBeCloseTo(595.28, 2);
    expect(getPageDimensions("a4").height).toBeCloseTo(841.89, 2);
  });

  it("applies heading and name casing cleanly", () => {
    expect(applyHeadingCase("professional experience", "uppercase")).toBe(
      "PROFESSIONAL EXPERIENCE"
    );
    expect(applyHeadingCase("PROFESSIONAL EXPERIENCE", "title")).toBe(
      "Professional Experience"
    );
    expect(applyNameCase("ALEX MORGAN", "title")).toBe("Alex Morgan");
    expect(applyNameCase("McDonald Lee", "title")).toBe("McDonald Lee");
    expect(applyNameCase("Alex Morgan", "uppercase")).toBe("ALEX MORGAN");
  });

  it("derives readable accent palette and detects low contrast", () => {
    const accented = applyAccentColor(DEFAULT_THEME_CONFIG, "#1E3A8A");
    expect(accented.preset).toBe("custom");
    expect(accented.colors.primary).toBe("#1E3A8A");
    expect(accented.colors.divider).toBe("#1E3A8A");
    expect(accented.colors.colorMode).toBe("accent");
    expect(contrastRatioOnWhite("#000000")).toBeGreaterThan(20);

    const lowContrast: ResumeThemeConfig = {
      ...DEFAULT_THEME_CONFIG,
      colors: {
        ...DEFAULT_THEME_CONFIG.colors,
        primary: "#E5E7EB",
        text: "#D1D5DB",
      },
    };
    const report = evaluateThemeAtsHealth(lowContrast);
    expect(report.status).toBe("check");
    expect(report.warnings.length).toBeGreaterThanOrEqual(2);
  });
});

describe("computeAutoFitThemeForOnePage", () => {
  it("tightens custom numeric sliders when present", () => {
    const custom: ResumeThemeConfig = {
      ...DEFAULT_THEME_CONFIG,
      typography: {
        ...DEFAULT_THEME_CONFIG.typography,
        bodySizePt: 10.2,
        lineHeight: 1.38,
      },
      layout: {
        ...DEFAULT_THEME_CONFIG.layout,
        marginTopPt: 48,
        marginBottomPt: 48,
        marginLeftPt: 48,
        marginRightPt: 48,
        sectionGapPt: 14,
        entryGapPt: 10,
        bulletGapPt: 4,
      },
    };

    const res = computeAutoFitThemeForOnePage(custom);
    expect(res.changed).toBe(true);
    expect(res.nextTheme.typography.bodySizePt!).toBeLessThan(10.2);
    expect(res.nextTheme.typography.lineHeight!).toBeLessThan(1.38);
    expect(res.nextTheme.layout.marginTopPt!).toBeLessThan(48);
    expect(res.nextTheme.layout.sectionGapPt!).toBeLessThan(14);
    expect(res.nextTheme.layout.entryGapPt!).toBeLessThan(10);
    expect(res.nextTheme.layout.bulletGapPt!).toBeLessThan(4);
  });
});
