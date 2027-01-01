import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildCoverLetterPdfBuffer, buildPdfBufferWithMeta, type ResumeInput } from "@/lib/pdf";
import { normalizePdfText, replaceMissing } from "@/lib/pdf-text";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import { RESUME_FONTS } from "@/lib/resume-fonts";
import type { ResumeThemeConfig } from "@/types";

/** What a reader (or an applicant tracking system) gets out of the PDF. */
async function readPdf(buffer: Buffer): Promise<string> {
  const pdf = await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  let text = "";
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    text += content.items.map((item) => ("str" in item ? item.str : "")).join(" ") + " ";
  }
  await pdf.destroy();
  return text.replace(/\s+/g, " ");
}

/** Each run of text on the first page, with its font and position. */
async function readItems(buffer: Buffer) {
  const pdf = await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const content = await (await pdf.getPage(1)).getTextContent();
  await pdf.destroy();
  return content.items.flatMap((item) => ("str" in item ? [item] : []));
}

function resumeWith(bullet: string, name = "Alex Morgan"): ResumeInput {
  return {
    name,
    email: "alex@example.com",
    phone: "",
    location: "Singapore",
    summary: "",
    skills: [],
    experience: [
      {
        job_title: "Engineer",
        company: "Acme",
        location: "",
        start_date: "2022",
        end_date: "2024",
        technologies: [],
        bullets: [bullet],
        description: null,
      },
    ],
    education: [],
    projects: [],
    certifications: [],
    languages: [],
    links: [],
  };
}

const withFont = (fontFamily: ResumeThemeConfig["typography"]["fontFamily"]): ResumeThemeConfig => ({
  ...DEFAULT_THEME_CONFIG,
  typography: { ...DEFAULT_THEME_CONFIG.typography, fontFamily, headingFontFamily: "same" },
});

describe("characters the chosen font lacks", () => {
  it.each(RESUME_FONTS.map((f) => f.id))("prints Cyrillic, Greek, Polish and Vietnamese in %s", async (id) => {
    const line = "Привет Ωμέγα Łódź Nguyễn done.";
    const { buffer, unprintable } = await buildPdfBufferWithMeta(resumeWith(line, "Анна Łęcka"), withFont(id));
    const text = await readPdf(buffer);
    expect(text).toContain(line);
    expect(text).toContain("АННА ŁĘCKA");
    expect(unprintable).toEqual([]);
  });

  it("marks Chinese, leaves emoji out and reports both", async () => {
    const { buffer, unprintable } = await buildPdfBufferWithMeta(
      resumeWith("Typed by hand: 中文 Привет 🚀 done."),
      withFont("Helvetica"),
    );
    expect(await readPdf(buffer)).toContain("Typed by hand: ?? Привет done.");
    expect(unprintable).toEqual(["中", "文", "🚀"]);
  });

  it("wraps long text in another font without losing any", async () => {
    const line = Array.from({ length: 80 }, (_, i) => `слово${i}`).join(" ");
    const { buffer } = await buildPdfBufferWithMeta(resumeWith(line), withFont("Helvetica"));
    expect(await readPdf(buffer)).toContain(line);
  });

  it("keeps the chosen font alone when it has every character", async () => {
    const { buffer, unprintable } = await buildPdfBufferWithMeta(
      resumeWith("Café “quoted” – 30% • €5"),
      withFont("Helvetica"),
    );
    expect(buffer.toString("latin1")).not.toContain("/FontFile2");
    expect(await readPdf(buffer)).toContain("Café “quoted” – 30% • €5");
    expect(unprintable).toEqual([]);
  });

  it.each(["▪", "▸"] as const)("keeps the chosen font for the text after a %s it lacks", async (bulletSymbol) => {
    const theme = withFont("Roboto");
    const line = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ");
    const { buffer } = await buildPdfBufferWithMeta(resumeWith(line), {
      ...theme,
      layout: { ...theme.layout, bulletSymbol },
    });
    const items = await readItems(buffer);
    const symbol = items.find((i) => i.str.includes(bulletSymbol))!;
    const words = items.filter((i) => /word\d/.test(i.str));
    expect(words.length).toBeGreaterThan(1); // it wraps
    expect(new Set(words.map((i) => i.fontName)).size).toBe(1);
    expect(words[0].fontName).not.toBe(symbol.fontName);
    expect(words[0].fontName).toBe(items.find((i) => i.str.includes("Singapore"))!.fontName);
    expect(words[0].transform[5]).toBeCloseTo(symbol.transform[5], 1);
    expect(await readPdf(buffer)).toContain(`${bulletSymbol} ${line}`);
  });

  it("puts text in another font on the same line height as its neighbours", async () => {
    const resume = { ...resumeWith("Plain."), skills: ["Plain", "Привет"] };
    const { buffer } = await buildPdfBufferWithMeta(resume, withFont("Helvetica"));
    const items = await readItems(buffer);
    const plain = items.find((i) => /Plain$/.test(i.str))!;
    const other = items.find((i) => i.str.includes("Привет"))!;
    expect(other.transform[5]).toBeCloseTo(plain.transform[5], 1);
  });

  it("copes with half an emoji left by cut-off text", async () => {
    const { buffer, unprintable } = await buildPdfBufferWithMeta(resumeWith("Cut \uD83D off"), withFont("Helvetica"));
    expect(await readPdf(buffer)).toContain("Cut off");
    expect(() => encodeURIComponent(unprintable.join(""))).not.toThrow();
  });

  it("prints Cyrillic in a cover letter", async () => {
    const buffer = await buildCoverLetterPdfBuffer(
      { candidate: { name: "Анна" }, company: "Яндекс", jobTitle: "Engineer", content: "Привет, team." },
      withFont("Times-Roman"),
    );
    const text = await readPdf(buffer);
    expect(text).toContain("Яндекс");
    expect(text).toContain("Привет, team.");
  });
});

describe("cleaning text for the PDF", () => {
  it("joins split accents and drops invisible characters", () => {
    expect(normalizePdfText("Cafe\u0301\u200B a\u202Fb x\u2011y")).toBe("Café a b x-y");
  });

  it("removes a whole emoji without a double space", () => {
    const flag = "a 🇸🇬 b 👍🏽 c";
    expect(replaceMissing(flag, new Set(["🇸", "🇬", "👍", "🏽"]))).toBe("a b c");
  });
});
