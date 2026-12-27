import { describe, expect, it } from "vitest";
import {
  buildCoverLetterPdfBuffer,
  buildPdfBufferWithMeta,
  type ResumeInput,
} from "@/lib/pdf";
import { DEFAULT_THEME_CONFIG, RESUME_PRESETS } from "@/lib/resume-presets";
import type { ResumeThemeConfig } from "@/types";

const SAMPLE_RESUME: ResumeInput = {
  name: "Alex Morgan",
  email: "alex.morgan@example.com",
  phone: "+65 9123 4567",
  location: "Singapore",
  professional_title: "Senior Software Engineer",
  summary: "Full-stack engineer focused on reliable distributed systems and TypeScript.",
  skills: ["TypeScript", "React", "Next.js", "PostgreSQL", "Docker", "Kubernetes"],
  experience: [
    {
      job_title: "Lead Engineer",
      company: "Nexus Cloud",
      location: "Singapore",
      start_date: "2022",
      end_date: "Present",
      technologies: ["TypeScript", "PostgreSQL"],
      bullets: [
        "Built resilient APIs handling 2M+ monthly active users.",
        "Reduced cloud infrastructure spend by 32% through rightsizing.",
      ],
      description: null,
    },
  ],
  education: [
    {
      degree: "BSc",
      field_of_study: "Computer Science",
      institution: "NUS",
      start_year: "2015",
      end_year: "2019",
    },
  ],
  projects: [
    {
      name: "Queue Engine",
      role: "Creator",
      url: "https://github.com/example/queue",
      date: "2024",
      technologies: ["Go", "Redis"],
      bullets: ["Processed 50,000 jobs/sec with zero data loss."],
      description: null,
    },
  ],
  certifications: [
    { name: "AWS Solutions Architect", issuer: "Amazon Web Services", year: "2023" },
  ],
  languages: ["English (Native)"],
  links: [{ label: "GitHub", url: "github.com/alexmorgan" }],
};

describe("PDF rendering with upgraded ResumeThemeConfig", () => {
  it("generates a valid US Letter PDF with Pure Monochrome default", async () => {
    const { buffer, pageCount } = await buildPdfBufferWithMeta(
      SAMPLE_RESUME,
      DEFAULT_THEME_CONFIG
    );
    const header = buffer.subarray(0, 5).toString("latin1");
    expect(header).toBe("%PDF-");
    expect(pageCount).toBe(1);
    const text = buffer.toString("latin1");
    expect(text).toContain("/MediaBox [0 0 612 792]");
  });

  it("generates an A4 PDF with bundled static TTF fonts and heading pairing", async () => {
    const theme: ResumeThemeConfig = {
      ...DEFAULT_THEME_CONFIG,
      typography: {
        ...DEFAULT_THEME_CONFIG.typography,
        fontFamily: "Inter",
        headingFontFamily: "Libre-Baskerville",
        bodySizePt: 9.2,
        nameSizePt: 23,
        lineHeight: 1.25,
        headingCase: "small_caps",
        nameCase: "title",
      },
      layout: {
        ...DEFAULT_THEME_CONFIG.layout,
        pageSize: "a4",
        showHeaderDivider: true,
        contactSeparator: "·",
        headingStyle: "double_rule",
        dividerStyle: "dashed",
        dividerThickness: 1.25,
        skillsLayout: "chips",
        entryHeaderLayout: "company_first",
        datePlacement: "inline",
        dateSeparator: "–",
        bulletSymbol: "▸",
        showTechnologiesLabel: false,
      },
    };

    const { buffer, pageCount } = await buildPdfBufferWithMeta(SAMPLE_RESUME, theme);
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pageCount).toBeGreaterThanOrEqual(1);
    const raw = buffer.toString("latin1");
    expect(raw).toContain("595.28");
    expect(raw).toContain("841.89");
  });

  it("renders every built-in preset cleanly without errors", async () => {
    for (const preset of RESUME_PRESETS) {
      const { buffer, pageCount } = await buildPdfBufferWithMeta(
        SAMPLE_RESUME,
        preset.config
      );
      expect(buffer.subarray(0, 5).toString("latin1"), preset.id).toBe("%PDF-");
      expect(buffer.byteLength, preset.id).toBeGreaterThan(2000);
      expect(pageCount, preset.id).toBeGreaterThanOrEqual(1);
    }
  });

  it("renders matching Cover Letter PDF in A4 with custom font and centered header", async () => {
    const theme = RESUME_PRESETS.find((p) => p.id === "classic_serif")!.config;
    const a4Theme: ResumeThemeConfig = {
      ...theme,
      layout: { ...theme.layout, pageSize: "a4" },
    };

    const buf = await buildCoverLetterPdfBuffer(
      {
        candidate: {
          name: "Alex Morgan",
          email: "alex@example.com",
          phone: "+65 9123 4567",
          location: "Singapore",
          links: [{ label: "LinkedIn", url: "linkedin.com/in/alex" }],
        },
        company: "Acme Corp",
        jobTitle: "Senior Engineer",
        content: "Dear Hiring Team,\n\nI am excited to apply.\n\nSincerely,\nAlex Morgan",
      },
      a4Theme
    );

    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(buf.toString("latin1")).toContain("595.28");
    expect(buf.toString("latin1")).toContain("841.89");
  });
});
