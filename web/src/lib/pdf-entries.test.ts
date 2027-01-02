import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildPdfBufferWithMeta, type ResumeInput } from "@/lib/pdf";
import { buildBaseResume } from "@/lib/demo/fixture/persona";
import { DEFAULT_THEME_CONFIG, RESUME_PRESETS } from "@/lib/resume-presets";
import type { CustomSection, ResumeThemeConfig } from "@/types";

/** The text of each page, without spaces, so that wrapped lines still match. */
async function readPages(resume: ResumeInput, theme: ResumeThemeConfig): Promise<string[]> {
  const { buffer } = await buildPdfBufferWithMeta(resume, theme);
  const pdf = await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join("").replace(/\s/g, ""));
  }
  await pdf.destroy();
  return pages;
}

const WORDS = "so that invoices go out on time and nobody has to fix them by hand";
const LONG_TITLE = "Targettitle for the whole platform, its billing service and every team that depends on it, in all regions";
const TECHNOLOGIES = Array.from({ length: 24 }, (_, i) => `Technology ${i}`);
const BULLETS = [`Firstbullet ${WORDS}, ${WORDS}, ${WORDS} Firstend`, WORDS];
const URL = "https://example.com/a-link";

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

/** A section whose first entry is `lines` lines tall, so its second entry can land anywhere on the page. */
type Section = (lines: string[], title: string, bullets: string[]) => Partial<ResumeInput>;

const SECTIONS: Record<string, Section> = {
  experience: (lines, title, bullets) => {
    const shared = { location: "Singapore", start_date: "2022", end_date: "2024", description: null };
    return {
      experience: [
        { ...shared, job_title: "Engineer", company: "Nexus", technologies: [], bullets: lines },
        { ...shared, job_title: title, company: "Example", technologies: TECHNOLOGIES, bullets },
      ],
    };
  },
  projects: (lines, title, bullets) => {
    const shared = { role: "Creator", date: "2024", description: null };
    return {
      projects: [
        { ...shared, name: "Queue", url: "", technologies: [], bullets: lines },
        { ...shared, name: title, url: URL, technologies: TECHNOLOGIES, bullets },
      ],
    };
  },
  custom_target: (lines, title, bullets) => ({
    custom_sections: [
      {
        id: "custom_target",
        title: "Volunteering",
        layout: "entries",
        always_include: true,
        entries: [
          { title: "Helper", bullets: lines },
          { title, subtitle: "Code Club", date: "2024", url: URL, bullets },
        ],
      } satisfies CustomSection,
    ],
  }),
};

function themeFor(
  base: ResumeThemeConfig,
  kind: string,
  layout: Partial<ResumeThemeConfig["layout"]> = {}
): ResumeThemeConfig {
  return {
    ...base,
    layout: {
      ...base.layout,
      ...layout,
      hiddenSections: [],
      sectionOrder: [kind] as ResumeThemeConfig["layout"]["sectionOrder"],
    },
  };
}

const fillerLines = (count: number) => Array.from({ length: count }, (_, i) => `Line ${i}`);
const pageOf = (pages: string[], text: string) => pages.findIndex((page) => page.includes(text));

const HEADER_LAYOUTS = ["title_first", "company_first", "compact_inline"] as const;
const DATE_PLACEMENTS = ["right", "inline"] as const;

const DESIGNS = RESUME_PRESETS.map((preset, i) => ({ id: preset.id, config: preset.config, i }));

describe("entries at the end of a page", () => {
  it("moves the second project to page 2 with its bullet in the sample resume", async () => {
    const resume = buildBaseResume("2027-01-01T00:00:00.000Z");
    const design = RESUME_PRESETS.find((preset) => /monospace/i.test(preset.name))!;
    const pages = await readPages(resume, design.config);
    const project = resume.projects[1];
    const bullet = (project.bullets?.[0] ?? project.description!).replace(/\s/g, "").slice(0, 30);
    expect(pageOf(pages, bullet)).toBe(1);
    expect(pageOf(pages, project.name.replace(/\s/g, ""))).toBe(1);
  });

  describe.each(Object.keys(SECTIONS))("%s", (kind) => {
    it.each(DESIGNS)("keeps the title with its first bullet: $id", async ({ id, config, i }) => {
      const titlePages = new Set<number>();
      for (let lines = 20 + (i % 3); lines < 56; lines += 3) {
        const own = lines % 2 === 0; // the design as it is, then with the other header layouts
        const theme = themeFor(
          config,
          kind,
          own
            ? {}
            : {
                entryHeaderLayout: HEADER_LAYOUTS[(lines + i) % HEADER_LAYOUTS.length],
                datePlacement: DATE_PLACEMENTS[((lines - 1) / 2 + i) % DATE_PLACEMENTS.length],
              }
        );
        const title = lines % 4 < 2 ? LONG_TITLE : "Targettitle";
        const pages = await readPages({ ...EMPTY, ...SECTIONS[kind](fillerLines(lines), title, BULLETS) }, theme);
        const page = pageOf(pages, "Targettitle");
        titlePages.add(page);
        expect(pageOf(pages, "Firstbullet"), `${id}, ${lines} lines`).toBe(page);
        expect(pageOf(pages, "Firstend"), `${id}, ${lines} lines`).toBe(page);
      }
      expect([...titlePages].sort()).toEqual([0, 1]); // the title landed on both sides of the break
    });

    it("keeps the title with a first bullet that is taller than a page", async () => {
      const bullet = `Firstbullet ${Array(90).fill(WORDS).join(", ")}`;
      const pages = await readPages(
        { ...EMPTY, ...SECTIONS[kind](fillerLines(10), "Targettitle", [bullet]) },
        themeFor(DEFAULT_THEME_CONFIG, kind)
      );
      expect(pageOf(pages, "Firstbullet")).toBe(pageOf(pages, "Targettitle"));
      expect(pages.every((page) => page.length > 0)).toBe(true);
    });
  });
});
