import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildPdfBufferWithMeta, type ResumeInput } from "@/lib/pdf";
import { buildBaseResume } from "@/lib/demo/fixture/persona";
import { DEFAULT_THEME_CONFIG, RESUME_PRESETS } from "@/lib/resume-presets";
import type { CustomSection, ResumeThemeConfig } from "@/types";

/** The text of each page, one string per run. */
async function readPages(resume: ResumeInput, theme: ResumeThemeConfig): Promise<string[][]> {
  const { buffer } = await buildPdfBufferWithMeta(resume, theme);
  const pdf = await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const pages: string[][] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    pages.push(
      content.items.flatMap((item) => ("str" in item && item.str.trim() ? [item.str.trim()] : []))
    );
  }
  await pdf.destroy();
  return pages;
}

const TITLE = "Target Heading";
const WORDS = "Rebuilt the billing service so that invoices go out on time and nobody has to fix them by hand";

const EMPTY: ResumeInput = {
  name: "Alex Morgan",
  email: "alex@example.com",
  phone: "",
  location: "Singapore",
  summary: "",
  skills: [],
  experience: [],
  education: [],
  projects: [],
  certifications: [],
  languages: [],
  links: [],
};

const custom = (section: Partial<CustomSection>): Partial<ResumeInput> => ({
  custom_sections: [{ id: "custom_target", title: TITLE, layout: "entries", always_include: true, ...section }],
});

/** One section of each kind, with a first entry that is as tall as real ones get. */
const SECTIONS: Record<string, Partial<ResumeInput>> = {
  summary: { summary: `${WORDS}. ${WORDS}. ${WORDS}.` },
  skills: { skills: Array.from({ length: 9 }, (_, i) => `Planning and delivery of large projects ${i}`) },
  experience: {
    experience: [
      {
        job_title: "Lead Engineer",
        company: "Nexus Cloud",
        location: "Singapore",
        start_date: "2022",
        end_date: "2024",
        technologies: ["TypeScript"],
        bullets: [`${WORDS}, ${WORDS}, ${WORDS}`, WORDS],
        description: null,
      },
    ],
  },
  education: {
    education: [
      {
        degree: "BSc",
        field_of_study: "Computer Science",
        institution: "NUS",
        start_year: "2015",
        end_year: "2019",
      },
    ],
  },
  projects: {
    projects: [
      {
        name: "Queue Engine",
        role: "Creator",
        url: "https://example.com/queue",
        date: "2024",
        technologies: ["Go"],
        bullets: [`${WORDS}, ${WORDS}, ${WORDS}`],
        description: null,
      },
    ],
  },
  certifications: { certifications: [{ name: "Cloud Architect", issuer: "Example Institute", year: "2023" }] },
  languages: { languages: ["English", "Malay"] },
  custom_entries: custom({
    entries: [{ title: "Volunteer", subtitle: "Code Club", date: "2024", bullets: [`${WORDS}, ${WORDS}`] }],
  }),
  custom_text: custom({ layout: "text", content: `${WORDS}. ${WORDS}.` }),
  custom_tags: custom({ layout: "tags", items: ["Chess", "Running"] }),
};

/** `lines` lines of text, then the section under test, so its heading can land anywhere on the page. */
function resumeWithSectionAfter(lines: number, kind: string): ResumeInput {
  const filler: CustomSection = {
    id: "custom_filler",
    title: "Filler",
    layout: "text",
    always_include: true,
    content: Array.from({ length: lines }, (_, i) => `Line ${i}`).join("\n"),
  };
  const section = SECTIONS[kind];
  return { ...EMPTY, ...section, custom_sections: [filler, ...(section.custom_sections ?? [])] };
}

function themeFor(base: ResumeThemeConfig, kind: string, layout: Partial<ResumeThemeConfig["layout"]> = {}): ResumeThemeConfig {
  const key = kind.startsWith("custom_") ? "custom_target" : kind;
  return {
    ...base,
    layout: {
      ...base.layout,
      ...layout,
      hiddenSections: [],
      sectionOrder: ["custom_filler", key] as ResumeThemeConfig["layout"]["sectionOrder"],
      customSectionTitles: { [key]: TITLE },
    },
  };
}

/** Small caps are spaced out, so their letters come back with spaces between them. */
const plain = (run: string) => run.replace(/\s/g, "").toLowerCase();
const isHeading = (run: string) => plain(run) === plain(TITLE);

const HEADING_STYLES = [
  "underline",
  "left_bar",
  "shaded_pill",
  "top_bottom_rule",
  "short_accent_rule",
  "double_rule",
  "borderless",
] as const;
const SKILLS_LAYOUTS = ["inline_wrap", "chips", "grid_2col", "grid_3col"] as const;

describe("section headings at the end of a page", () => {
  it("moves Projects to page 2 with its first project in the sample resume", async () => {
    const resume = buildBaseResume("2027-01-01T00:00:00.000Z");
    const pages = await readPages(resume, DEFAULT_THEME_CONFIG);
    expect(pages[0]).not.toContain("PROJECTS");
    expect(pages[1].slice(0, 2)).toEqual(["PROJECTS", resume.projects[0].name]);
  });

  it.each(Object.keys(SECTIONS))("never leaves the heading alone: %s", async (kind) => {
    const headingPages = new Set<number>();
    for (let lines = 34; lines < 62; lines++) {
      const preset = RESUME_PRESETS[lines % RESUME_PRESETS.length];
      const theme = themeFor(preset.config, kind, {
        headingStyle: HEADING_STYLES[lines % HEADING_STYLES.length],
        skillsLayout: SKILLS_LAYOUTS[lines % SKILLS_LAYOUTS.length],
      });
      const pages = await readPages(resumeWithSectionAfter(lines, kind), theme);
      const page = pages.findIndex((runs) => runs.some(isHeading));
      headingPages.add(page);
      expect(isHeading(pages[page].at(-1)!), `${preset.id}, ${lines} lines`).toBe(false);
    }
    expect([...headingPages].sort()).toEqual([0, 1]); // the heading landed on both sides of the break
  });

  it("keeps the heading with a first entry that is taller than a page", async () => {
    const resume: ResumeInput = {
      ...EMPTY,
      summary: WORDS,
      projects: [{ ...SECTIONS.projects.projects![0], bullets: [Array(70).fill(WORDS).join(", ")] }],
    };
    const pages = await readPages(resume, themeFor(DEFAULT_THEME_CONFIG, "projects"));
    const page = pages.find((runs) => runs.some(isHeading))!;
    expect(isHeading(page.at(-1)!)).toBe(false);
  });
});
