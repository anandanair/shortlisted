import PDFDocument from "pdfkit";
import { CustomSection, Links, Resume, ResumeThemeConfig } from "@/types";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import { registerPdfFontFamily, type PdfFontSet } from "@/lib/pdf-fonts";
import { installPdfTextFallback } from "@/lib/pdf-text";
import {
  applyHeadingCase,
  applyNameCase,
  normalizeThemeConfig,
  type ResolvedThemeConfig,
} from "@/lib/resume-theme-utils";
import {
  DEFAULT_PDF_SECTION_TITLES,
  PREDEFINED_SECTION_LABELS,
  normalizeLinkHref,
  normalizeLinksList,
  resolveResumeSectionConfig,
} from "@/lib/resume-sections";

// The API receives a resume data object without technical metadata fields
export type ResumeInput = Omit<
  Resume,
  "id" | "created_at" | "parsed_at" | "last_updated" | "resume_link" | "theme_config"
>;

interface PdfRenderCtx {
  doc: PDFKit.PDFDocument;
  theme: ResolvedThemeConfig;
  bodyFonts: PdfFontSet;
  headingFonts: PdfFontSet;
  contentWidth: number;
  pageWidth: number;
  pageHeight: number;
}

// --- Abbreviation-safe sentence splitter ---
const ABBREVIATIONS: Record<string, string> = {
  "e.g.": "TEMP_EG",
  "i.e.": "TEMP_IE",
  "etc.": "TEMP_ETC",
  "vs.": "TEMP_VS",
  "Mr.": "TEMP_MR",
  "Mrs.": "TEMP_MRS",
  "Ms.": "TEMP_MS",
  "Dr.": "TEMP_DR",
  "St.": "TEMP_ST",
  "Ph.D.": "TEMP_PHD",
  "U.S.": "TEMP_US",
  "U.K.": "TEMP_UK",
};

function protectAbbreviations(text: string): string {
  let result = text;
  for (const [abbr, placeholder] of Object.entries(ABBREVIATIONS)) {
    result = result.replaceAll(abbr, placeholder);
  }
  return result;
}

function restoreAbbreviations(text: string): string {
  let result = text;
  for (const [abbr, placeholder] of Object.entries(ABBREVIATIONS)) {
    result = result.replaceAll(placeholder, abbr);
  }
  return result;
}

function splitIntoSentences(text: string): string[] {
  const protectedText = protectAbbreviations(text.trim());
  const rawSentences = protectedText.split(". ");

  const sentences: string[] = [];
  for (let i = 0; i < rawSentences.length; i++) {
    let sentence = rawSentences[i];
    if (!sentence) continue;
    sentence = restoreAbbreviations(sentence);

    if (
      i < rawSentences.length - 1 ||
      ![".", "!", "?"].includes(sentence[sentence.length - 1])
    ) {
      sentence = sentence + ".";
    }

    sentences.push(sentence.trim());
  }
  return sentences;
}

function isNA(value: string | null | undefined): boolean {
  if (!value) return true;
  const upper = value.trim().toUpperCase();
  return (
    upper === "" ||
    upper === "NA" ||
    upper === "N/A" ||
    upper === "NONE" ||
    upper === "NULL" ||
    upper === "UNDEFINED"
  );
}

/**
 * Strips leading bullet symbols, asterisks, dashes, and extra whitespace
 * so bullets never render double markers like "• - " or "• • "
 */
export function cleanBulletText(text: string): string {
  if (!text) return "";
  return text.trim().replace(/^[\s•*–—◦▪‣⁃▸+\-]+/g, "").trim();
}

function getBulletLines(description: string): string[] {
  if (description.includes("\n")) {
    return description.split("\n").map(cleanBulletText).filter(Boolean);
  }
  return splitIntoSentences(description).map(cleanBulletText).filter(Boolean);
}

function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
  separator: string
): string {
  const sep = separator === "to" ? " to " : ` ${separator} `;
  if (!isNA(start) && !isNA(end)) return `${start!.trim()}${sep}${end!.trim()}`;
  if (!isNA(start)) return `${start!.trim()}${sep}Present`;
  if (!isNA(end)) return end!.trim();
  return "";
}

// --- Helper: Check if we need a new page ---
function ensureSpace(ctx: PdfRenderCtx, neededHeight: number) {
  if (ctx.doc.y + neededHeight > ctx.pageHeight - ctx.theme.margins.bottom) {
    ctx.doc.addPage();
  }
}

// --- Styled horizontal rule (solid / dashed / dotted) ---
function drawHorizontalRule(
  ctx: PdfRenderCtx,
  y: number,
  xStart: number = ctx.theme.margins.left,
  xEnd: number = ctx.pageWidth - ctx.theme.margins.right,
  color: string = ctx.theme.colors.divider,
  thickness: number = ctx.theme.dividerThickness,
  style: ResolvedThemeConfig["dividerStyle"] = ctx.theme.dividerStyle
) {
  const { doc } = ctx;
  doc.save();
  if (style === "dashed") {
    doc.dash(5, { space: 3 });
  } else if (style === "dotted") {
    doc.dash(Math.max(0.8, thickness), { space: Math.max(2.2, thickness * 2.2) });
  } else {
    doc.undash();
  }
  doc
    .moveTo(xStart, y)
    .lineTo(xEnd, y)
    .strokeColor(color)
    .lineWidth(thickness)
    .stroke();
  doc.undash();
  doc.restore();
}

/** How far drawSectionHeading moves down the page, without the gap above the heading. */
function sectionHeadingHeight(ctx: PdfRenderCtx, title: string, characterSpacing: number): number {
  const { doc, theme, headingFonts, contentWidth } = ctx;
  const { sizes, headingStyle, showDividers } = theme;

  doc.font(headingFonts.bold).fontSize(sizes.heading);
  const width = headingStyle === "left_bar" ? contentWidth - 9 : contentWidth;
  const textH = doc.heightOfString(title, { width, characterSpacing });

  if (headingStyle === "left_bar") return Math.max(sizes.heading + 2, textH + 1) + 5;
  if (headingStyle === "shaded_pill") return sizes.heading + 6 + 5;
  if (headingStyle === "borderless") return textH + 5;
  if (headingStyle === "top_bottom_rule") return textH + (showDividers ? 3.5 + 2 + 6 : 5);
  if (headingStyle === "short_accent_rule") return textH + (showDividers ? 2.5 + 6 : 5);
  if (headingStyle === "double_rule") return textH + (showDividers ? 1.5 + 7.5 : 5);
  return textH + (showDividers ? 2 + 6 : 4); // "underline"
}

/**
 * Section heading supporting 7 ATS-safe styles & headingCase.
 * `firstBlockHeight` is the room the section's first entry needs below the heading. Without room
 * for both, both go to the next page, so the caller draws that entry without checking again.
 */
function drawSectionHeading(ctx: PdfRenderCtx, rawTitle: string, firstBlockHeight: number) {
  const { doc, theme, headingFonts, contentWidth } = ctx;
  const { margins, sizes, colors, headingStyle, headingCase } = theme;
  const title = applyHeadingCase(rawTitle, headingCase);
  const charSpacing = headingCase === "small_caps" ? 1.1 : 0;

  if (doc.y > margins.top + 5) {
    const neededHeight =
      theme.sectionGapPt + sectionHeadingHeight(ctx, title, charSpacing) + firstBlockHeight;
    // An entry taller than a page can't be kept whole: a page of its own is the most it gets.
    ensureSpace(ctx, Math.min(neededHeight, ctx.pageHeight - margins.top - margins.bottom));
  }
  if (doc.y > margins.top + 5) {
    doc.y += theme.sectionGapPt;
  }

  doc.font(headingFonts.bold).fontSize(sizes.heading).fillColor(colors.primary);
  const textOptions = {
    width: contentWidth,
    characterSpacing: charSpacing,
  };

  if (headingStyle === "left_bar") {
    const barY = doc.y;
    const textH = doc.heightOfString(title, {
      ...textOptions,
      width: contentWidth - 9,
    });
    const barHeight = Math.max(sizes.heading + 2, textH + 1);
    doc.rect(margins.left, barY + 0.5, 3.5, barHeight).fillColor(colors.primary).fill();
    doc
      .font(headingFonts.bold)
      .fontSize(sizes.heading)
      .fillColor(colors.primary)
      .text(title, margins.left + 9, barY + 0.5, {
        ...textOptions,
        width: contentWidth - 9,
      });
    doc.y = barY + barHeight + 5;
  } else if (headingStyle === "shaded_pill") {
    const pillY = doc.y;
    const pillHeight = sizes.heading + 6;
    doc
      .save()
      .rect(margins.left, pillY - 1, contentWidth, pillHeight)
      .fillColor(colors.primary)
      .fillOpacity(0.1)
      .fill()
      .restore();
    doc
      .font(headingFonts.bold)
      .fontSize(sizes.heading)
      .fillColor(colors.primary)
      .text(title, margins.left + 6, pillY + 2, {
        ...textOptions,
        width: contentWidth - 12,
      });
    doc.y = pillY + pillHeight + 5;
  } else if (headingStyle === "top_bottom_rule") {
    const topY = doc.y;
    if (theme.showDividers) {
      drawHorizontalRule(ctx, topY, margins.left, ctx.pageWidth - margins.right, colors.divider, Math.max(0.5, theme.dividerThickness * 0.75));
      doc.y = topY + 3.5;
    }
    doc.text(title, margins.left, doc.y, textOptions);
    if (theme.showDividers) {
      const bottomY = doc.y + 2;
      drawHorizontalRule(ctx, bottomY, margins.left, ctx.pageWidth - margins.right, colors.divider, theme.dividerThickness);
      doc.y = bottomY + 6;
    } else {
      doc.y += 5;
    }
  } else if (headingStyle === "short_accent_rule") {
    doc.text(title, margins.left, doc.y, textOptions);
    if (theme.showDividers) {
      const ruleY = doc.y + 2.5;
      const barWidth = Math.min(44, contentWidth * 0.14);
      drawHorizontalRule(
        ctx,
        ruleY,
        margins.left,
        margins.left + barWidth,
        colors.divider,
        Math.max(1.5, theme.dividerThickness),
        "solid"
      );
      doc.y = ruleY + 6;
    } else {
      doc.y += 5;
    }
  } else if (headingStyle === "double_rule") {
    doc.text(title, margins.left, doc.y, textOptions);
    if (theme.showDividers) {
      const y1 = doc.y + 1.5;
      const lw = Math.max(0.5, theme.dividerThickness * 0.7);
      drawHorizontalRule(ctx, y1, margins.left, ctx.pageWidth - margins.right, colors.divider, lw, "solid");
      drawHorizontalRule(ctx, y1 + 2.5, margins.left, ctx.pageWidth - margins.right, colors.divider, lw, "solid");
      doc.y = y1 + 7.5;
    } else {
      doc.y += 5;
    }
  } else if (headingStyle === "borderless") {
    doc.text(title, margins.left, doc.y, textOptions);
    doc.y += 5;
  } else {
    // Default: "underline"
    doc.text(title, margins.left, doc.y, textOptions);
    if (theme.showDividers) {
      const ruleY = doc.y + 2;
      drawHorizontalRule(ctx, ruleY);
      doc.y = ruleY + 6;
    } else {
      doc.y += 4;
    }
  }
}

// --- Room for a section's next entry; the first one brings the section heading along ---
function startEntry(ctx: PdfRenderCtx, title: string, index: number, neededHeight: number) {
  const { margins } = ctx.theme;
  if (index === 0) drawSectionHeading(ctx, title, neededHeight);
  // An entry taller than a page gets a page of its own, but never an empty page before it.
  else ensureSpace(ctx, Math.min(neededHeight, ctx.pageHeight - margins.top - margins.bottom));
}

/**
 * Room an entry needs from its title to the end of its first bullet, so the two stay on one page.
 * `metaLines` are the lines between them: the link and the technologies.
 */
function entryStartHeight(
  ctx: PdfRenderCtx,
  header: EntryHeader,
  metaLines: { text: string; font: string; gapAfter: number }[],
  firstBullet: string | undefined
): number {
  const { doc, theme, contentWidth } = ctx;
  let height = entryHeaderHeight(ctx, header);
  for (const line of metaLines) {
    doc.font(line.font).fontSize(theme.sizes.meta);
    height += doc.heightOfString(line.text, { width: contentWidth }) + line.gapAfter;
  }
  if (firstBullet) height += bulletHeight(ctx, firstBullet);
  return height;
}

/** The bullets an entry shows: its own, or its description split into lines. */
function entryBullets(
  bullets: string[] | null | undefined,
  description: string | null | undefined
): string[] {
  const raw =
    bullets && bullets.length > 0 ? bullets : isNA(description) ? [] : getBulletLines(description!);
  return raw.filter((b) => !isNA(b)).map(cleanBulletText).filter((b) => !isNA(b));
}

/** "Technologies: …", or "" when the entry has none. */
function technologiesLine(ctx: PdfRenderCtx, technologies: string[] | null | undefined): string {
  const names = (technologies || []).filter((t) => !isNA(t));
  if (names.length === 0) return "";
  return `${ctx.theme.showTechnologiesLabel ? "Technologies: " : ""}${names.join(", ")}`;
}

/** How far drawBullet moves down the page. */
function bulletHeight(ctx: PdfRenderCtx, text: string): number {
  const { doc, theme, bodyFonts, contentWidth } = ctx;
  doc.font(bodyFonts.regular).fontSize(theme.sizes.body);
  const textHeight = doc.heightOfString(`${theme.bulletSymbol} ${text}`, {
    width: contentWidth - 12,
    lineGap: theme.lineGap,
  });
  return textHeight + theme.bulletGapPt;
}

// --- Bullet point text ---
function drawBullet(ctx: PdfRenderCtx, text: string) {
  const { doc, theme, bodyFonts, contentWidth } = ctx;
  const { sizes, colors, margins, lineGap, bulletSymbol, bulletGapPt } = theme;
  const line = `${bulletSymbol} ${text}`;

  doc
    .font(bodyFonts.regular)
    .fontSize(sizes.body)
    .fillColor(colors.text)
    .text(line, margins.left + 12, doc.y, {
      width: contentWidth - 12,
      lineGap,
    });
  doc.y += bulletGapPt;
}

/** startEntry already made room for the first bullet, so it always stays below the entry's title. */
function drawBulletList(ctx: PdfRenderCtx, bullets: string[]) {
  for (const [index, bulletText] of bullets.entries()) {
    if (index > 0) ensureSpace(ctx, bulletHeight(ctx, bulletText));
    drawBullet(ctx, bulletText);
  }
}

// --- Two-column row (left text + right-aligned text) ---
function drawTwoColumnRow(
  ctx: PdfRenderCtx,
  leftText: string,
  leftFont: string,
  leftSize: number,
  leftColor: string,
  rightText: string,
  rightFont: string,
  rightSize: number,
  rightColor: string,
  leftWidth: number,
  rightWidth: number,
  neededHeight: number = 18
) {
  const { doc, theme } = ctx;
  ensureSpace(ctx, neededHeight);
  const startY = doc.y;

  doc.font(leftFont).fontSize(leftSize).fillColor(leftColor);
  const cleanLeftText = leftText.replace(/<\/?b>/g, "");
  doc.text(cleanLeftText, theme.margins.left, startY, {
    width: leftWidth,
    continued: false,
  });
  const leftEndY = doc.y;

  if (rightText) {
    doc.font(rightFont).fontSize(rightSize).fillColor(rightColor);
    doc.text(rightText, theme.margins.left + leftWidth, startY, {
      width: rightWidth,
      align: "right",
    });
    doc.y = Math.max(leftEndY, doc.y);
  } else {
    doc.y = leftEndY;
  }
}

interface EntryHeader {
  primaryText: string;
  secondaryText: string;
  dates: string;
  subtitleFallback?: string;
  dateWidth?: number;
}

/** How far drawEntryHeader moves down the page. Keep the two in step. */
function entryHeaderHeight(ctx: PdfRenderCtx, opts: EntryHeader): number {
  const { doc, theme, bodyFonts, contentWidth } = ctx;
  const { sizes, entryHeaderLayout, datePlacement } = theme;
  const measure = (text: string, font: string, size: number, width: number) =>
    text ? doc.font(font).fontSize(size).heightOfString(text.replace(/<\/?b>/g, ""), { width }) : 0;

  const titleHeight = (title: string) => {
    if (opts.dates && datePlacement === "right") {
      const dateWidth = opts.dateWidth ?? 138;
      return Math.max(
        measure(title, bodyFonts.bold, sizes.jobTitle, contentWidth - dateWidth),
        measure(opts.dates, bodyFonts.italic, sizes.meta, dateWidth)
      );
    }
    // Dates behind the title are printed smaller, so this is at least as tall as what is drawn.
    const text = [title, opts.dates && `(${opts.dates})`].filter(Boolean).join("  ");
    return measure(text, bodyFonts.bold, sizes.jobTitle, contentWidth);
  };

  if (entryHeaderLayout === "compact_inline") {
    return titleHeight([opts.primaryText, opts.secondaryText].filter(Boolean).join(" — ")) + 2;
  }

  const isCompanyFirst = entryHeaderLayout === "company_first" && opts.secondaryText;
  const line1 = isCompanyFirst ? opts.secondaryText : opts.primaryText;
  const line2 = isCompanyFirst ? opts.primaryText : opts.secondaryText;
  const line2Font = isCompanyFirst ? bodyFonts.italic : bodyFonts.bold;
  return titleHeight(line1) + (line2 ? measure(line2, line2Font, sizes.body, contentWidth) + 2.5 : 1.5);
}

// --- Shared entry header renderer supporting Title-first, Company-first, Compact 1-line & Right/Inline dates ---
function drawEntryHeader(ctx: PdfRenderCtx, opts: EntryHeader) {
  const { doc, theme, bodyFonts, contentWidth } = ctx;
  const { sizes, colors, margins, entryHeaderLayout, datePlacement } = theme;
  const rightWidth = opts.dateWidth ?? 138;
  const leftWidth = opts.dates && datePlacement === "right" ? contentWidth - rightWidth : contentWidth;

  const isCompanyFirst = entryHeaderLayout === "company_first" && opts.secondaryText;
  const isCompact = entryHeaderLayout === "compact_inline";

  if (isCompact) {
    const combined = [opts.primaryText, opts.secondaryText].filter(Boolean).join(" — ");
    const inlineLabel =
      opts.dates && datePlacement === "inline" && combined
        ? `${combined}  ·  ${opts.dates}`
        : combined || opts.dates;

    if (datePlacement === "right" && opts.dates) {
      drawTwoColumnRow(
        ctx,
        combined,
        bodyFonts.bold,
        sizes.jobTitle,
        colors.primary,
        opts.dates,
        bodyFonts.italic,
        sizes.meta,
        colors.light,
        leftWidth,
        rightWidth,
        sizes.jobTitle + 2
      );
    } else if (inlineLabel) {
      doc
        .font(bodyFonts.bold)
        .fontSize(sizes.jobTitle)
        .fillColor(colors.primary)
        .text(combined, margins.left, doc.y, {
          width: contentWidth,
          continued: Boolean(opts.dates && datePlacement === "inline"),
        });
      if (opts.dates && datePlacement === "inline") {
        doc
          .font(bodyFonts.italic)
          .fontSize(sizes.meta)
          .fillColor(colors.light)
          .text(`  (${opts.dates})`, { continued: false });
      }
    }
    doc.y += 2;
    return;
  }

  const line1 = isCompanyFirst ? opts.secondaryText : opts.primaryText;
  const line2 = isCompanyFirst ? opts.primaryText : opts.secondaryText;
  const line2Font = isCompanyFirst ? bodyFonts.italic : bodyFonts.bold;

  if (datePlacement === "right" && opts.dates) {
    drawTwoColumnRow(
      ctx,
      line1,
      bodyFonts.bold,
      sizes.jobTitle,
      colors.primary,
      opts.dates,
      bodyFonts.italic,
      sizes.meta,
      colors.light,
      leftWidth,
      rightWidth,
      sizes.jobTitle + 2
    );
  } else if (line1) {
    doc
      .font(bodyFonts.bold)
      .fontSize(sizes.jobTitle)
      .fillColor(colors.primary)
      .text(line1, margins.left, doc.y, {
        width: contentWidth,
        continued: Boolean(opts.dates && datePlacement === "inline"),
      });
    if (opts.dates && datePlacement === "inline") {
      doc
        .font(bodyFonts.italic)
        .fontSize(sizes.meta)
        .fillColor(colors.light)
        .text(`  (${opts.dates})`, { continued: false });
    }
  }

  if (line2) {
    doc
      .font(line2Font)
      .fontSize(sizes.body)
      .fillColor(colors.secondary)
      .text(line2, margins.left, doc.y, { width: contentWidth });
    doc.y += 2.5;
  } else {
    doc.y += 1.5;
  }
}

// ==========================================
// SECTION RENDERERS
// ==========================================

function renderSummary(ctx: PdfRenderCtx, resumeData: ResumeInput, title: string) {
  if (!resumeData.summary || isNA(resumeData.summary)) return;
  const { doc, theme, bodyFonts, contentWidth } = ctx;

  drawSectionHeading(ctx, title, 28);

  let cleanedSummary = resumeData.summary.replace(/<\/?b>/g, "");
  if (cleanedSummary.startsWith('"') && cleanedSummary.endsWith('"')) {
    cleanedSummary = cleanedSummary.slice(1, -1);
  }

  doc
    .font(bodyFonts.regular)
    .fontSize(theme.sizes.body)
    .fillColor(theme.colors.text)
    .text(cleanedSummary, theme.margins.left, doc.y, {
      width: contentWidth,
      lineGap: theme.lineGap,
    });
  doc.y += 3;
}

function renderTagItems(ctx: PdfRenderCtx, items: string[], title: string) {
  const cleanItems = items.filter((s) => !isNA(s));
  if (cleanItems.length === 0) return;

  const { doc, theme, bodyFonts, contentWidth } = ctx;
  const { sizes, colors, margins, skillsLayout, skillsSeparator, bulletSymbol } = theme;

  if (skillsLayout === "inline_wrap") {
    drawSectionHeading(ctx, title, 28);
    const sep = skillsSeparator === "," ? ", " : `  ${skillsSeparator}  `;
    doc
      .font(bodyFonts.regular)
      .fontSize(sizes.body)
      .fillColor(colors.text)
      .text(cleanItems.join(sep), margins.left, doc.y, {
        width: contentWidth,
        lineGap: Math.max(2, theme.lineGap),
      });
    doc.y += 4;
    return;
  }

  if (skillsLayout === "chips") {
    doc.font(bodyFonts.regular).fontSize(Math.max(8, sizes.body - 0.5));
    const chipFontSize = Math.max(8, sizes.body - 0.5);
    const padX = 6;
    const padY = 2.5;
    const gapX = 5;
    const gapY = 4;
    const chipHeight = chipFontSize + padY * 2;

    drawSectionHeading(ctx, title, 28);
    let cursorX = margins.left;
    let cursorY = doc.y;

    for (const item of cleanItems) {
      doc.font(bodyFonts.regular).fontSize(chipFontSize);
      const textW = doc.widthOfString(item);
      const chipW = Math.min(contentWidth, textW + padX * 2);

      if (cursorX > margins.left && cursorX + chipW > margins.left + contentWidth) {
        cursorX = margins.left;
        cursorY += chipHeight + gapY;
        doc.y = cursorY;
        ensureSpace(ctx, chipHeight + 4);
        cursorY = doc.y;
      }

      doc
        .save()
        .roundedRect(cursorX, cursorY, chipW, chipHeight, 3)
        .fillColor(colors.primary)
        .fillOpacity(0.08)
        .fill()
        .strokeColor(colors.primary)
        .strokeOpacity(0.18)
        .lineWidth(0.5)
        .stroke()
        .restore();

      doc
        .font(bodyFonts.regular)
        .fontSize(chipFontSize)
        .fillColor(colors.text)
        .text(item, cursorX + padX, cursorY + padY - 0.3, {
          width: chipW - padX * 2,
          lineBreak: false,
        });

      cursorX += chipW + gapX;
    }

    doc.y = cursorY + chipHeight + 5;
    return;
  }

  // Grid: 2-column or 3-column
  const numColumns = skillsLayout === "grid_2col" ? 2 : 3;
  const colWidth = contentWidth / numColumns;
  const rows = Math.ceil(cleanItems.length / numColumns);
  const cellLineGap = Math.max(1.2, theme.lineGap * 0.8);
  const cellPad = (column: number) => (column === 0 ? 0 : 8);
  const cellWidth = (column: number) => colWidth - cellPad(column) - 4;

  doc.font(bodyFonts.regular).fontSize(sizes.body);
  const firstRowHeight = Math.max(
    ...cleanItems.slice(0, numColumns).map((item, column) =>
      doc.heightOfString(`${bulletSymbol} ${item}`, {
        width: cellWidth(column),
        lineGap: cellLineGap,
      })
    )
  );
  drawSectionHeading(ctx, title, Math.max(28, firstRowHeight));

  for (let i = 0; i < rows; i++) {
    if (i > 0) ensureSpace(ctx, 15);
    const rowY = doc.y;
    let maxHeight = 0;

    for (let j = 0; j < numColumns; j++) {
      const itemIndex = i * numColumns + j;
      if (itemIndex < cleanItems.length) {
        const itemText = `${bulletSymbol} ${cleanItems[itemIndex]}`;
        const colX = margins.left + j * colWidth + cellPad(j);

        doc
          .font(bodyFonts.regular)
          .fontSize(sizes.body)
          .fillColor(colors.text)
          .text(itemText, colX, rowY, {
            width: cellWidth(j),
            lineGap: cellLineGap,
          });

        const cellHeight = doc.y - rowY;
        if (cellHeight > maxHeight) maxHeight = cellHeight;
      }
    }
    doc.y = rowY + maxHeight + Math.max(1.5, theme.bulletGapPt);
  }
  doc.y += 3;
}

function renderSkills(ctx: PdfRenderCtx, resumeData: ResumeInput, title: string) {
  if (!resumeData.skills || resumeData.skills.length === 0) return;
  renderTagItems(ctx, resumeData.skills, title);
}

function renderExperience(ctx: PdfRenderCtx, resumeData: ResumeInput, title: string) {
  const visibleExperiences = (resumeData.experience || []).filter((exp) => !exp?.hidden);
  if (visibleExperiences.length === 0) return;

  const { doc, theme, bodyFonts, contentWidth } = ctx;

  for (const [index, exp] of visibleExperiences.entries()) {
    const jobTitle = isNA(exp.job_title) ? "" : exp.job_title;
    const companyParts: string[] = [];
    if (!isNA(exp.company)) companyParts.push(exp.company!);
    if (!isNA(exp.location)) companyParts.push(exp.location!);
    const companyLocation = companyParts.join(" | ");
    const dates = formatDateRange(exp.start_date, exp.end_date, theme.dateSeparator);

    const bullets = entryBullets(exp.bullets, exp.description);
    const technologies = technologiesLine(ctx, exp.technologies);
    const header: EntryHeader = {
      primaryText: jobTitle,
      secondaryText: companyLocation,
      dates,
      dateWidth: 144,
    };
    const metaLines = technologies
      ? [{ text: technologies, font: bodyFonts.italic, gapAfter: 2.5 }]
      : [];

    startEntry(ctx, title, index, entryStartHeight(ctx, header, metaLines, bullets[0]));
    drawEntryHeader(ctx, header);

    if (technologies) {
      doc
        .font(bodyFonts.italic)
        .fontSize(theme.sizes.meta)
        .fillColor(theme.colors.light)
        .text(technologies, theme.margins.left, doc.y, { width: contentWidth });
      doc.y += 2.5;
    }

    if (bullets.length > 0) {
      drawBulletList(ctx, bullets);
    }

    doc.y += theme.entryGapPt;
  }
}

function renderEducation(ctx: PdfRenderCtx, resumeData: ResumeInput, title: string) {
  const visibleEducation = (resumeData.education || []).filter((edu) => !edu?.hidden);
  if (visibleEducation.length === 0) return;

  const { doc, theme } = ctx;

  for (const [index, edu] of visibleEducation.entries()) {
    let degreeInfo = isNA(edu.degree) ? "" : edu.degree;
    if (!isNA(edu.field_of_study)) {
      degreeInfo += degreeInfo ? `, ${edu.field_of_study}` : edu.field_of_study;
    }

    let years = "";
    if (!isNA(edu.start_year) && !isNA(edu.end_year)) {
      years = formatDateRange(edu.start_year, edu.end_year, theme.dateSeparator);
    } else if (!isNA(edu.start_year)) {
      years = `Started ${edu.start_year}`;
    } else if (!isNA(edu.end_year)) {
      years = `Graduated ${edu.end_year}`;
    }

    const institution = isNA(edu.institution) ? "" : edu.institution!;

    startEntry(ctx, title, index, 42);
    drawEntryHeader(ctx, {
      primaryText: degreeInfo,
      secondaryText: institution,
      dates: years,
      dateWidth: 130,
    });

    doc.y += Math.max(4, theme.entryGapPt - 1);
  }
}

function renderProjects(ctx: PdfRenderCtx, resumeData: ResumeInput, title: string) {
  const visibleProjects = (resumeData.projects || []).filter(
    (proj) => !proj?.hidden && !isNA(proj?.name)
  );
  if (visibleProjects.length === 0) return;

  const { doc, theme, bodyFonts, contentWidth } = ctx;

  for (const [index, proj] of visibleProjects.entries()) {
    const projBullets = entryBullets(proj.bullets, proj.description);
    const technologies = technologiesLine(ctx, proj.technologies);

    const dateText = !isNA(proj.date) ? proj.date! : "";
    const roleText = !isNA(proj.role) ? proj.role! : "";

    const header: EntryHeader = {
      primaryText: proj.name,
      secondaryText: roleText,
      dates: dateText,
      dateWidth: 140,
    };
    const metaLines = [
      ...(isNA(proj.url) ? [] : [{ text: proj.url!, font: bodyFonts.regular, gapAfter: 2 }]),
      ...(technologies ? [{ text: technologies, font: bodyFonts.italic, gapAfter: 2.5 }] : []),
    ];

    startEntry(ctx, title, index, entryStartHeight(ctx, header, metaLines, projBullets[0]));
    drawEntryHeader(ctx, header);

    if (!isNA(proj.url)) {
      const href = normalizeLinkHref(proj.url!);
      doc
        .font(bodyFonts.regular)
        .fontSize(theme.sizes.meta)
        .fillColor(theme.colors.primary)
        .text(proj.url!, theme.margins.left, doc.y, {
          link: href,
          underline: true,
          width: contentWidth,
        });
      doc.y += 2;
    }

    if (technologies) {
      doc
        .font(bodyFonts.italic)
        .fontSize(theme.sizes.meta)
        .fillColor(theme.colors.light)
        .text(technologies, theme.margins.left, doc.y, { width: contentWidth });
      doc.y += 2.5;
    }

    if (projBullets.length > 0) {
      drawBulletList(ctx, projBullets);
    }

    doc.y += theme.entryGapPt;
  }
}

function renderCertifications(ctx: PdfRenderCtx, resumeData: ResumeInput, title: string) {
  const visibleCertifications = (resumeData.certifications || []).filter(
    (cert) => !cert?.hidden && (!isNA(cert?.name) || !isNA(cert?.issuer))
  );
  if (visibleCertifications.length === 0) return;

  const { doc, theme, bodyFonts, contentWidth } = ctx;

  for (const [index, cert] of visibleCertifications.entries()) {
    const certName = isNA(cert.name) ? "" : cert.name;
    const yearText = isNA(cert.year) ? "" : cert.year!;

    startEntry(ctx, title, index, 38);
    drawTwoColumnRow(
      ctx,
      certName,
      bodyFonts.bold,
      theme.sizes.body,
      theme.colors.text,
      yearText,
      bodyFonts.italic,
      theme.sizes.meta,
      theme.colors.light,
      contentWidth - 120,
      120,
      theme.sizes.body + 2
    );

    if (!isNA(cert.issuer)) {
      doc
        .font(bodyFonts.regular)
        .fontSize(theme.sizes.body)
        .fillColor(theme.colors.secondary)
        .text(cert.issuer!, theme.margins.left, doc.y, { width: contentWidth });
    }

    doc.y += Math.max(4, theme.entryGapPt - 2);
  }
}

function renderLanguages(ctx: PdfRenderCtx, resumeData: ResumeInput, title: string) {
  if (!resumeData.languages || resumeData.languages.length === 0) return;
  const langList = resumeData.languages.filter((l) => !isNA(l));
  if (langList.length === 0) return;

  const { doc, theme, bodyFonts, contentWidth } = ctx;
  drawSectionHeading(ctx, title, 22);

  doc
    .font(bodyFonts.regular)
    .fontSize(theme.sizes.body)
    .fillColor(theme.colors.text)
    .text(langList.join(", "), theme.margins.left, doc.y, {
      width: contentWidth,
    });
  doc.y += 4;
}

function renderCustomSection(
  ctx: PdfRenderCtx,
  section: CustomSection,
  title: string
) {
  const { doc, theme, bodyFonts, contentWidth } = ctx;

  if (section.layout === "tags") {
    const items = (section.items || []).filter((i) => !isNA(i));
    if (items.length === 0) return;
    renderTagItems(ctx, items, title);
    return;
  }

  if (section.layout === "text") {
    const content = (section.content || "").trim();
    if (!content || isNA(content)) return;

    drawSectionHeading(ctx, title, 28);
    doc
      .font(bodyFonts.regular)
      .fontSize(theme.sizes.body)
      .fillColor(theme.colors.text)
      .text(content, theme.margins.left, doc.y, {
        width: contentWidth,
        lineGap: theme.lineGap,
      });
    doc.y += 3;
    return;
  }

  const entries = (section.entries || []).filter(
    (e) =>
      e &&
      !e.hidden &&
      (!isNA(e.title) ||
        !isNA(e.subtitle) ||
        (e.bullets && e.bullets.some((b) => !isNA(b))) ||
        !isNA(e.description))
  );
  if (entries.length === 0) return;

  for (const [index, entry] of entries.entries()) {
    const entryTitle = isNA(entry.title) ? "" : entry.title.trim();
    const bullets = entryBullets(entry.bullets, entry.description);

    const subtitleParts: string[] = [];
    if (!isNA(entry.subtitle)) subtitleParts.push(entry.subtitle!.trim());
    if (!isNA(entry.location)) subtitleParts.push(entry.location!.trim());
    const subtitleLine = subtitleParts.join(" | ");
    const dateText = !isNA(entry.date) ? entry.date!.trim() : "";

    const header: EntryHeader = {
      primaryText: entryTitle,
      secondaryText: subtitleLine,
      dates: dateText,
      dateWidth: 140,
    };
    const metaLines = isNA(entry.url)
      ? []
      : [{ text: entry.url!.trim(), font: bodyFonts.regular, gapAfter: 2 }];

    startEntry(ctx, title, index, entryStartHeight(ctx, header, metaLines, bullets[0]));
    drawEntryHeader(ctx, header);

    if (!isNA(entry.url)) {
      const rawUrl = entry.url!.trim();
      const href = normalizeLinkHref(rawUrl);
      doc
        .font(bodyFonts.regular)
        .fontSize(theme.sizes.meta)
        .fillColor(theme.colors.primary)
        .text(rawUrl, theme.margins.left, doc.y, {
          link: href,
          underline: true,
          width: contentWidth,
        });
      doc.y += 2;
    }

    if (bullets.length > 0) {
      drawBulletList(ctx, bullets);
    }

    doc.y += Math.max(4, theme.entryGapPt - 1);
  }
}

// --- Shared document header renderer (used by Resume & Cover Letter) ---
function drawDocumentHeader(
  ctx: PdfRenderCtx,
  opts: {
    name?: string;
    professionalTitle?: string;
    contactParts: string[];
    linkItems: { label: string; url: string }[];
  }
) {
  const { doc, theme, bodyFonts, headingFonts, contentWidth } = ctx;
  const { margins, sizes, colors, headerStyle, nameCase, contactSeparator } = theme;
  const isCentered = headerStyle === "stacked_center";
  const contactSep = ` ${contactSeparator} `;

  const renderClickableLinksLine = (
    items: { label: string; url: string }[],
    boxX: number,
    boxWidth: number,
    startY: number,
    align: "left" | "center" | "right"
  ): number => {
    if (items.length === 0) return startY;
    doc.font(bodyFonts.regular).fontSize(sizes.contact);
    const sepWidth = doc.widthOfString(contactSep);
    const lineHeight = doc.currentLineHeight(true) + 2;

    const lines: { label: string; url: string }[][] = [];
    let currentLine: { label: string; url: string }[] = [];
    let currentLineWidth = 0;

    for (const item of items) {
      const itemW = doc.widthOfString(item.label);
      const addW = currentLine.length === 0 ? itemW : sepWidth + itemW;
      if (currentLine.length > 0 && currentLineWidth + addW > boxWidth) {
        lines.push(currentLine);
        currentLine = [item];
        currentLineWidth = itemW;
      } else {
        currentLine.push(item);
        currentLineWidth += addW;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);

    let y = startY;
    for (const line of lines) {
      const totalWidth = line.reduce(
        (acc, item, i) => acc + doc.widthOfString(item.label) + (i > 0 ? sepWidth : 0),
        0
      );
      let cursorX = boxX;
      if (align === "center") {
        cursorX = boxX + Math.max(0, (boxWidth - totalWidth) / 2);
      } else if (align === "right") {
        cursorX = boxX + Math.max(0, boxWidth - totalWidth);
      }

      for (let i = 0; i < line.length; i++) {
        const item = line[i];
        const w = doc.widthOfString(item.label);
        doc
          .font(bodyFonts.regular)
          .fontSize(sizes.contact)
          .fillColor(colors.primary)
          .text(item.label, cursorX, y, {
            width: w + 4,
            link: item.url,
            underline: true,
            continued: false,
          });
        doc.y = y;
        cursorX += w;

        if (i < line.length - 1) {
          doc
            .font(bodyFonts.regular)
            .fontSize(sizes.contact)
            .fillColor(colors.secondary)
            .text(contactSep, cursorX, y, {
              width: sepWidth + 4,
              continued: false,
            });
          doc.y = y;
          cursorX += sepWidth;
        }
      }
      y += lineHeight;
    }

    doc.y = y;
    return y;
  };

  const displayName = opts.name ? applyNameCase(opts.name, nameCase) : "";

  if (headerStyle === "split_twocol") {
    const leftWidth = Math.floor(contentWidth * 0.56);
    const rightWidth = contentWidth - leftWidth - 10;
    const rightX = margins.left + leftWidth + 10;
    const topY = margins.top;

    let leftEndY = topY;
    if (displayName) {
      doc
        .font(headingFonts.bold)
        .fontSize(sizes.name * 0.94)
        .fillColor(colors.primary)
        .text(displayName, margins.left, topY, { width: leftWidth, align: "left" });
      leftEndY = doc.y;
    }
    if (opts.professionalTitle) {
      doc
        .font(headingFonts.bold)
        .fontSize(sizes.heading)
        .fillColor(colors.secondary)
        .text(opts.professionalTitle, margins.left, leftEndY + 1.5, {
          width: leftWidth,
          align: "left",
        });
      leftEndY = doc.y;
    }

    let rightEndY = topY;
    if (opts.contactParts.length > 0) {
      doc
        .font(bodyFonts.regular)
        .fontSize(sizes.contact)
        .fillColor(colors.secondary)
        .text(opts.contactParts.join(contactSep), rightX, topY, {
          width: rightWidth,
          align: "right",
        });
      rightEndY = doc.y;
    }

    if (opts.linkItems.length > 0) {
      rightEndY = renderClickableLinksLine(
        opts.linkItems,
        rightX,
        rightWidth,
        rightEndY + 2,
        "right"
      );
    }

    doc.y = Math.max(leftEndY, rightEndY) + 4;
  } else {
    if (displayName) {
      doc
        .font(headingFonts.bold)
        .fontSize(sizes.name)
        .fillColor(colors.primary)
        .text(displayName, margins.left, margins.top, {
          width: contentWidth,
          align: isCentered ? "center" : "left",
        });
      doc.moveDown(0.12);
    }

    if (opts.professionalTitle) {
      doc
        .font(headingFonts.bold)
        .fontSize(sizes.heading + 0.5)
        .fillColor(colors.secondary)
        .text(opts.professionalTitle, margins.left, doc.y, {
          width: contentWidth,
          align: isCentered ? "center" : "left",
        });
      doc.moveDown(0.18);
    }

    if (opts.contactParts.length > 0) {
      doc
        .font(bodyFonts.regular)
        .fontSize(sizes.contact)
        .fillColor(colors.secondary)
        .text(opts.contactParts.join(contactSep), margins.left, doc.y, {
          width: contentWidth,
          align: isCentered ? "center" : "left",
        });
      doc.y += 2;
    }

    if (opts.linkItems.length > 0) {
      renderClickableLinksLine(
        opts.linkItems,
        margins.left,
        contentWidth,
        doc.y,
        isCentered ? "center" : "left"
      );
      doc.y += 2;
    }
  }

  if (theme.showHeaderDivider) {
    const ruleY = doc.y + 4;
    drawHorizontalRule(ctx, ruleY);
    doc.y = ruleY + 6;
  } else {
    doc.y += 3;
  }
}

// ==========================================
// MAIN PDF BUILDER
// ==========================================

export interface PdfBufferWithMeta {
  buffer: Buffer;
  pageCount: number;
  /** Characters no resume font has. The PDF shows "?" for them, or leaves emoji out. */
  unprintable: string[];
}

export async function buildPdfBufferWithMeta(
  resumeData: ResumeInput,
  styleConfig?: ResumeThemeConfig
): Promise<PdfBufferWithMeta> {
  const rawTheme: ResumeThemeConfig = styleConfig || DEFAULT_THEME_CONFIG;
  const theme = normalizeThemeConfig(rawTheme);
  const { sectionOrder, hiddenSections, sectionTitles, customSectionMap } =
    resolveResumeSectionConfig(resumeData, rawTheme);

  const { width: pageWidth, height: pageHeight } = theme.pageDimensions;
  const contentWidth = pageWidth - theme.margins.left - theme.margins.right;

  const doc = new PDFDocument({
    size: [pageWidth, pageHeight],
    margins: {
      top: theme.margins.top,
      bottom: theme.margins.bottom,
      left: theme.margins.left,
      right: theme.margins.right,
    },
    autoFirstPage: true,
    bufferPages: true,
  });

  const unprintable = installPdfTextFallback(doc);
  const bodyFonts = registerPdfFontFamily(doc, theme.bodyFont);
  const headingFonts =
    theme.headingFont === theme.bodyFont
      ? bodyFonts
      : registerPdfFontFamily(doc, theme.headingFont);

  const ctx: PdfRenderCtx = {
    doc,
    theme,
    bodyFonts,
    headingFonts,
    contentWidth,
    pageWidth,
    pageHeight,
  };

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  // Content professional title takes priority; legacy layout.professionalTitle kept only as fallback
  const professionalTitle =
    resumeData.professional_title?.trim() ||
    rawTheme.layout?.professionalTitle?.trim();

  const contactParts: string[] = [];
  if (!isNA(resumeData.email)) contactParts.push(resumeData.email);
  if (!resumeData.hide_phone && !isNA(resumeData.phone)) {
    contactParts.push(resumeData.phone);
  }
  if (!resumeData.hide_location && !isNA(resumeData.location)) {
    contactParts.push(resumeData.location);
  }
  if (!isNA(resumeData.header_note)) {
    contactParts.push(resumeData.header_note!.trim());
  }

  const linkItems: { label: string; url: string }[] = !hiddenSections.has("links")
    ? normalizeLinksList(resumeData.links)
        .filter((item) => item.label.trim() || item.url.trim())
        .map((item) => ({
          label: item.label.trim() || item.url.trim(),
          url: normalizeLinkHref(item.url),
        }))
    : [];

  drawDocumentHeader(ctx, {
    name: resumeData.name,
    professionalTitle,
    contactParts,
    linkItems,
  });

  // ===== DYNAMIC SECTIONS =====
  for (const section of sectionOrder) {
    if (hiddenSections.has(section)) continue;

    const customSec = customSectionMap.get(section);
    if (customSec) {
      const customTitle =
        customSec.title || sectionTitles[section] || "Custom Section";
      renderCustomSection(ctx, customSec, customTitle);
      continue;
    }

    const resolvedLabel = sectionTitles[section];
    const hasCustomTitle =
      resolvedLabel && resolvedLabel !== PREDEFINED_SECTION_LABELS[section];
    const title = hasCustomTitle
      ? resolvedLabel
      : DEFAULT_PDF_SECTION_TITLES[section] || section;

    switch (section) {
      case "summary":
        renderSummary(ctx, resumeData, title);
        break;
      case "skills":
        renderSkills(ctx, resumeData, title);
        break;
      case "experience":
        renderExperience(ctx, resumeData, title);
        break;
      case "education":
        renderEducation(ctx, resumeData, title);
        break;
      case "projects":
        renderProjects(ctx, resumeData, title);
        break;
      case "certifications":
        renderCertifications(ctx, resumeData, title);
        break;
      case "languages":
        renderLanguages(ctx, resumeData, title);
        break;
    }
  }

  const pageCount = doc.bufferedPageRange()?.count || 1;
  doc.end();
  const buffer = await pdfPromise;
  return { buffer, pageCount, unprintable: [...unprintable] };
}

export async function buildPdfBuffer(
  resumeData: ResumeInput,
  styleConfig?: ResumeThemeConfig
): Promise<Buffer> {
  const { buffer } = await buildPdfBufferWithMeta(resumeData, styleConfig);
  return buffer;
}

// ==========================================
// COVER LETTER PDF GENERATOR
// ==========================================

export interface CoverLetterPdfInput {
  candidate: {
    name?: string;
    email?: string;
    phone?: string;
    location?: string;
    links?: Links | null;
  };
  company: string;
  jobTitle: string;
  content: string;
  date?: string;
}

/**
 * Compiles a pixel-perfect, ATS-standard Cover Letter PDF using PDFKit.
 * Fully harmonizes with the candidate's active ResumeThemeConfig (fonts, page
 * size, margins, colors, header alignment, contact separator, divider style).
 */
export async function buildCoverLetterPdfBuffer(
  input: CoverLetterPdfInput,
  styleConfig?: ResumeThemeConfig
): Promise<Buffer> {
  const rawTheme: ResumeThemeConfig = styleConfig || DEFAULT_THEME_CONFIG;
  const theme = normalizeThemeConfig(rawTheme);
  const { width: pageWidth, height: pageHeight } = theme.pageDimensions;
  const contentWidth = pageWidth - theme.margins.left - theme.margins.right;

  const doc = new PDFDocument({
    size: [pageWidth, pageHeight],
    margins: {
      top: theme.margins.top,
      bottom: theme.margins.bottom,
      left: theme.margins.left,
      right: theme.margins.right,
    },
    autoFirstPage: true,
    bufferPages: true,
  });

  installPdfTextFallback(doc);
  const bodyFonts = registerPdfFontFamily(doc, theme.bodyFont);
  const headingFonts =
    theme.headingFont === theme.bodyFont
      ? bodyFonts
      : registerPdfFontFamily(doc, theme.headingFont);

  const ctx: PdfRenderCtx = {
    doc,
    theme,
    bodyFonts,
    headingFonts,
    contentWidth,
    pageWidth,
    pageHeight,
  };

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const contactParts: string[] = [];
  if (input.candidate.email && !isNA(input.candidate.email)) {
    contactParts.push(input.candidate.email);
  }
  if (input.candidate.phone && !isNA(input.candidate.phone)) {
    contactParts.push(input.candidate.phone);
  }
  if (input.candidate.location && !isNA(input.candidate.location)) {
    contactParts.push(input.candidate.location);
  }

  const linkItems = normalizeLinksList(input.candidate.links)
    .filter((item) => item.label.trim() || item.url.trim())
    .map((item) => ({
      label: item.label.trim() || item.url.trim(),
      url: normalizeLinkHref(item.url),
    }));

  // Use matching header layout with forced subtle rule separating letterhead from body
  drawDocumentHeader(
    {
      ...ctx,
      theme: {
        ...theme,
        sizes: { ...theme.sizes, name: Math.max(16, theme.sizes.name * 0.9) },
        showHeaderDivider: true,
      },
    },
    {
      name: input.candidate.name?.trim() || "Candidate",
      contactParts,
      linkItems,
    }
  );

  doc.y += 10;

  const displayDate =
    input.date ||
    new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

  const bodyLineGap = Math.max(1.5, theme.lineGap + 0.5);

  doc
    .font(bodyFonts.regular)
    .fontSize(theme.sizes.body)
    .fillColor(theme.colors.secondary)
    .text(displayDate, theme.margins.left, doc.y, { width: contentWidth });
  doc.y += 12;

  doc
    .font(bodyFonts.bold)
    .fontSize(theme.sizes.body)
    .fillColor(theme.colors.text)
    .text("Hiring Team", theme.margins.left, doc.y, { width: contentWidth });
  doc.y += 2;
  doc
    .font(bodyFonts.regular)
    .fontSize(theme.sizes.body)
    .fillColor(theme.colors.secondary)
    .text(input.company, theme.margins.left, doc.y, { width: contentWidth });
  doc.y += 14;

  doc
    .font(headingFonts.bold)
    .fontSize(theme.sizes.body + 0.5)
    .fillColor(theme.colors.primary)
    .text(`RE: Application for ${input.jobTitle}`, theme.margins.left, doc.y, {
      width: contentWidth,
    });
  doc.y += 14;

  const rawParagraphs = input.content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of rawParagraphs) {
    const isSignOff = /^sincerely,|^best regards,|^regards,|^thank you,/i.test(para);
    if (isSignOff) {
      doc.y += 8;
    }

    doc
      .font(bodyFonts.regular)
      .fontSize(theme.sizes.body)
      .fillColor(theme.colors.text)
      .text(para, theme.margins.left, doc.y, {
        width: contentWidth,
        lineGap: bodyLineGap,
        align: "left",
      });
    doc.y += 10;
  }

  doc.end();
  return await pdfPromise;
}
