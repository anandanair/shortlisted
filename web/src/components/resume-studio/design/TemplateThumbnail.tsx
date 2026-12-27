"use client";

import type { CSSProperties } from "react";
import type { ResumeThemeConfig } from "@/types";
import { getPreviewCssFontFamily } from "@/lib/resume-fonts";
import { normalizeThemeConfig } from "@/lib/resume-theme-utils";

interface TemplateThumbnailProps {
  config: ResumeThemeConfig;
  className?: string;
}

/**
 * High-fidelity miniature resume page sized via CSS container queries (`cqi`).
 * Scales every margin, heading, rule, bullet, and skill chip proportionally to
 * its card width so the sheet looks like a real printed resume filled cleanly
 * from top to bottom — zero blank bottom void.
 *
 * Always wrapped in `.light` so the sheet renders as white paper in dark mode.
 */
export function TemplateThumbnail({ config, className = "" }: TemplateThumbnailProps) {
  const resolved = normalizeThemeConfig(config);
  const bodyFont = getPreviewCssFontFamily(resolved.bodyFont);
  const headingFont = getPreviewCssFontFamily(resolved.headingFont);
  const {
    colors,
    headingStyle,
    headerStyle,
    skillsLayout,
    bulletSymbol,
    showHeaderDivider,
    dividerStyle,
    entryHeaderLayout,
    pageSize,
    headingCase,
    nameCase,
  } = resolved;

  const isCompact = resolved.sizes.body <= 9;
  const isWide = resolved.margins.left >= 42;
  const isCentered = headerStyle === "stacked_center";
  const isSplit = headerStyle === "split_twocol";
  const lineBorderStyle: CSSProperties["borderStyle"] =
    dividerStyle === "dashed"
      ? "dashed"
      : dividerStyle === "dotted"
      ? "dotted"
      : "solid";

  const padX = isWide ? "8.2cqi" : isCompact ? "5.2cqi" : "6.4cqi";
  const padY = isWide ? "7cqi" : isCompact ? "4.6cqi" : "5.8cqi";
  const sectionGap = isCompact ? "2.6cqi" : "3.4cqi";
  const entryGap = isCompact ? "1.6cqi" : "2.1cqi";
  const bodyFs = isCompact ? "2.5cqi" : "2.65cqi";
  const metaFs = "2.25cqi";
  const headingFs = isCompact ? "2.95cqi" : "3.1cqi";
  const nameFs = isSplit ? "6.2cqi" : isCompact ? "6.2cqi" : "6.9cqi";
  const barH = "1.15cqi";

  const formatHeading = (text: string) =>
    headingCase === "title" ? text : text.toUpperCase();

  const renderHeading = (text: string) => {
    const baseStyle: CSSProperties = {
      fontFamily: headingFont,
      color: colors.primary,
      fontSize: headingFs,
      fontWeight: 700,
      letterSpacing: headingCase === "small_caps" ? "0.1em" : "0.03em",
      lineHeight: 1.15,
    };

    if (headingStyle === "left_bar") {
      return (
        <div
          style={{
            ...baseStyle,
            borderLeft: `1.1cqi solid ${colors.primary}`,
            paddingLeft: "2cqi",
          }}
        >
          {formatHeading(text)}
        </div>
      );
    }

    if (headingStyle === "shaded_pill") {
      return (
        <div
          style={{
            ...baseStyle,
            backgroundColor: `${colors.primary}18`,
            padding: "1cqi 2cqi",
            borderRadius: "0.9cqi",
          }}
        >
          {formatHeading(text)}
        </div>
      );
    }

    if (headingStyle === "top_bottom_rule") {
      return (
        <div
          style={{
            ...baseStyle,
            borderTop: `0.35cqi ${lineBorderStyle} ${colors.divider}`,
            borderBottom: `0.45cqi ${lineBorderStyle} ${colors.divider}`,
            padding: "0.85cqi 0",
          }}
        >
          {formatHeading(text)}
        </div>
      );
    }

    if (headingStyle === "short_accent_rule") {
      return (
        <div>
          <div style={baseStyle}>{formatHeading(text)}</div>
          <div
            style={{
              width: "12cqi",
              height: "0.75cqi",
              backgroundColor: colors.divider,
              marginTop: "0.75cqi",
              borderRadius: "0.4cqi",
            }}
          />
        </div>
      );
    }

    if (headingStyle === "double_rule") {
      return (
        <div
          style={{
            ...baseStyle,
            borderBottom: `1.3cqi double ${colors.divider}`,
            paddingBottom: "0.85cqi",
          }}
        >
          {formatHeading(text)}
        </div>
      );
    }

    if (headingStyle === "borderless") {
      return <div style={baseStyle}>{formatHeading(text)}</div>;
    }

    return (
      <div
        style={{
          ...baseStyle,
          borderBottom: `${Math.max(0.45, resolved.dividerThickness * 0.42)}cqi ${lineBorderStyle} ${colors.divider}`,
          paddingBottom: "0.65cqi",
        }}
      >
        {formatHeading(text)}
      </div>
    );
  };

  const renderLine = (width: string, opacity = 0.24, color = colors.text) => (
    <div
      style={{
        width,
        height: barH,
        borderRadius: "0.6cqi",
        backgroundColor: color,
        opacity,
      }}
    />
  );

  const renderBullet = (width: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: "1.4cqi" }}>
      <span
        style={{
          color: colors.secondary,
          fontSize: bodyFs,
          lineHeight: 1,
          flexShrink: 0,
        }}
      >
        {bulletSymbol}
      </span>
      {renderLine(width, 0.26)}
    </div>
  );

  const renderRole = (
    title: string,
    company: string,
    dates: string,
    bullets: string[]
  ) => {
    const isCompanyFirst = entryHeaderLayout === "company_first";
    const isInline = entryHeaderLayout === "compact_inline";
    const topLeft = isInline
      ? `${title} — ${company}`
      : isCompanyFirst
      ? company
      : title;
    const subLeft = isCompanyFirst ? title : company;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "0.8cqi" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: "2cqi",
          }}
        >
          <span
            style={{
              fontWeight: 700,
              color: colors.primary,
              fontSize: bodyFs,
              lineHeight: 1.2,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {topLeft}
          </span>
          <span
            style={{
              color: colors.light,
              fontSize: metaFs,
              fontStyle: "italic",
              flexShrink: 0,
              lineHeight: 1.1,
            }}
          >
            {dates}
          </span>
        </div>

        {!isInline && (
          <div
            style={{
              color: colors.secondary,
              fontSize: metaFs,
              fontWeight: isCompanyFirst ? 400 : 600,
              fontStyle: isCompanyFirst ? "italic" : "normal",
              lineHeight: 1.15,
            }}
          >
            {subLeft}
          </div>
        )}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "0.9cqi",
            paddingLeft: "1.6cqi",
            marginTop: "0.2cqi",
          }}
        >
          {bullets.map((w, idx) => (
            <div key={idx}>{renderBullet(w)}</div>
          ))}
        </div>
      </div>
    );
  };

  const aspectClass = pageSize === "a4" ? "aspect-[210/297]" : "aspect-[8.5/11]";

  return (
    <div
      className={`light relative w-full overflow-hidden rounded-[6px] bg-card shadow-md ring-1 ring-black/8 ${aspectClass} ${className}`}
      style={{
        containerType: "inline-size",
        fontFamily: bodyFont,
      }}
      aria-hidden
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: `${padY} ${padX}`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: sectionGap }}>
          {/* Header */}
          <div>
            {isSplit ? (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "3cqi",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: headingFont,
                      fontWeight: 700,
                      color: colors.primary,
                      fontSize: nameFs,
                      lineHeight: 1.05,
                      letterSpacing: nameCase === "uppercase" ? "0.02em" : "-0.01em",
                    }}
                  >
                    {nameCase === "title" ? "Alex Morgan" : "ALEX MORGAN"}
                  </div>
                  <div
                    style={{
                      color: colors.secondary,
                      fontSize: "2.8cqi",
                      fontWeight: 600,
                      marginTop: "0.6cqi",
                    }}
                  >
                    Senior Product Engineer
                  </div>
                </div>
                <div
                  style={{
                    textAlign: "right",
                    color: colors.light,
                    fontSize: metaFs,
                    lineHeight: 1.35,
                    flexShrink: 0,
                  }}
                >
                  <div>alex@morgan.dev</div>
                  <div>San Francisco, CA</div>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: isCentered ? "center" : "left" }}>
                <div
                  style={{
                    fontFamily: headingFont,
                    fontWeight: 700,
                    color: colors.primary,
                    fontSize: nameFs,
                    lineHeight: 1.05,
                    letterSpacing: nameCase === "uppercase" ? "0.03em" : "-0.01em",
                  }}
                >
                  {nameCase === "title" ? "Alex Morgan" : "ALEX MORGAN"}
                </div>
                <div
                  style={{
                    color: colors.secondary,
                    fontSize: "2.75cqi",
                    fontWeight: 600,
                    marginTop: "0.55cqi",
                  }}
                >
                  Senior Product Engineer
                </div>
                <div
                  style={{
                    color: colors.light,
                    fontSize: metaFs,
                    marginTop: "0.7cqi",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  alex@morgan.dev {resolved.contactSeparator} +1 555 0142{" "}
                  {resolved.contactSeparator} San Francisco
                </div>
              </div>
            )}

            {showHeaderDivider && (
              <div
                style={{
                  marginTop: "2cqi",
                  borderBottom: `0.55cqi ${lineBorderStyle} ${colors.divider}`,
                }}
              />
            )}
          </div>

          {/* Summary */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.3cqi" }}>
            {renderHeading("Summary")}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.95cqi" }}>
              {renderLine("98%", 0.25)}
              {renderLine("93%", 0.22)}
              {renderLine("72%", 0.2)}
            </div>
          </div>

          {/* Experience */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.4cqi" }}>
            {renderHeading("Experience")}
            <div style={{ display: "flex", flexDirection: "column", gap: entryGap }}>
              {renderRole("Lead Engineer", "Nexus Cloud", "2022–Now", [
                "94%",
                "86%",
                "78%",
              ])}
              {renderRole("Software Engineer", "Apex Systems", "2019–22", [
                "91%",
                "82%",
              ])}
              {renderRole("Frontend Developer", "Harbor Labs", "2017–19", [
                "88%",
                "74%",
              ])}
            </div>
          </div>

          {/* Skills */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.3cqi" }}>
            {renderHeading("Skills")}
            {skillsLayout === "chips" ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "1.2cqi" }}>
                {["TypeScript", "React", "Node.js", "PostgreSQL", "AWS", "Docker"].map(
                  (skill) => (
                    <span
                      key={skill}
                      style={{
                        fontSize: "2.15cqi",
                        color: colors.text,
                        backgroundColor: `${colors.primary}14`,
                        border: `0.3cqi solid ${colors.primary}30`,
                        borderRadius: "0.85cqi",
                        padding: "0.45cqi 1.5cqi",
                        lineHeight: 1.2,
                      }}
                    >
                      {skill}
                    </span>
                  )
                )}
              </div>
            ) : skillsLayout === "inline_wrap" ? (
              <div
                style={{
                  fontSize: "2.3cqi",
                  color: colors.text,
                  opacity: 0.78,
                  lineHeight: 1.45,
                }}
              >
                TypeScript {resolved.skillsSeparator} React {resolved.skillsSeparator}{" "}
                Next.js {resolved.skillsSeparator} Node.js {resolved.skillsSeparator}{" "}
                PostgreSQL {resolved.skillsSeparator} Kubernetes{" "}
                {resolved.skillsSeparator} AWS
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    skillsLayout === "grid_2col" ? "repeat(2, 1fr)" : "repeat(3, 1fr)",
                  gap: "1cqi 2cqi",
                }}
              >
                {["TypeScript", "React", "Node.js", "PostgreSQL", "Docker", "AWS"].map(
                  (skill) => (
                    <div
                      key={skill}
                      style={{
                        fontSize: "2.2cqi",
                        color: colors.text,
                        opacity: 0.8,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {bulletSymbol} {skill}
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          {/* Projects */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.2cqi" }}>
            {renderHeading("Projects")}
            {renderRole("Task Scheduler", "Open Source", "2024", ["90%", "68%"])}
          </div>
        </div>

        {/* Bottom-anchored Education & Certs for a balanced, full-page sheet */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "1.2cqi",
            marginTop: sectionGap,
          }}
        >
          {renderHeading("Education")}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: "2cqi",
            }}
          >
            <span
              style={{
                fontSize: bodyFs,
                fontWeight: 700,
                color: colors.text,
              }}
            >
              B.Sc. Computer Science
            </span>
            <span style={{ fontSize: metaFs, color: colors.light, fontStyle: "italic" }}>
              2013–17
            </span>
          </div>
          <div style={{ fontSize: metaFs, color: colors.secondary }}>
            National University
          </div>
        </div>
      </div>
    </div>
  );
}
