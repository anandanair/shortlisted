"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Palette, Type } from "lucide-react";
import type {
  FontFamilyOption,
  HeadingCaseOption,
  HeadingFontFamilyOption,
  NameCaseOption,
  ResumeThemeConfig,
} from "@/types";
import { RESUME_FONTS } from "@/lib/resume-fonts";
import {
  CURATED_COLOR_SWATCHES,
  applyAccentColor,
  evaluateThemeAtsHealth,
  normalizeThemeConfig,
} from "@/lib/resume-theme-utils";
import { AppSelect } from "@/components/ui/app-select";
import { Slider } from "@/components/ui/slider";
import { sectionLabel } from "@/components/shared/surfaces";

interface StyleTabProps {
  theme: ResumeThemeConfig;
  onThemeChange: (updater: (prev: ResumeThemeConfig) => ResumeThemeConfig) => void;
}

const FONT_OPTIONS = RESUME_FONTS.map((f) => ({
  value: f.id,
  label: f.label,
  description: `${f.category === "sans" ? "Sans" : f.category === "serif" ? "Serif" : "Mono"} · ${f.description}`,
}));

const HEADING_FONT_OPTIONS = [
  { value: "same", label: "Same as body", description: "Unified typography" },
  ...FONT_OPTIONS,
];

function segBtn(active: boolean) {
  return `rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
    active
      ? "border-primary bg-primary-soft text-primary-soft-foreground font-semibold"
      : "border-border bg-card text-foreground-secondary hover:bg-muted"
  }`;
}

export function StyleTab({ theme, onThemeChange }: StyleTabProps) {
  const [showCustomColors, setShowCustomColors] = useState(
    theme.colors.colorMode === "custom"
  );
  const resolved = normalizeThemeConfig(theme);
  const health = evaluateThemeAtsHealth(theme);

  const patchTypography = (patch: Partial<ResumeThemeConfig["typography"]>) => {
    onThemeChange((prev) => ({
      ...prev,
      preset: "custom",
      typography: { ...prev.typography, ...patch },
    }));
  };

  const patchColor = (key: keyof ResumeThemeConfig["colors"], value: string) => {
    onThemeChange((prev) => ({
      ...prev,
      preset: "custom",
      colors: { ...prev.colors, [key]: value, colorMode: "custom" },
    }));
  };

  return (
    <div className="space-y-3">
      {/* Colors */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Palette className="size-4 text-primary" />
            <span>Colors</span>
          </div>
          {health.status === "check" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning-soft-foreground border border-warning-border">
              <AlertTriangle className="size-3" />
              Low contrast
            </span>
          )}
        </div>

        {/* Curated Swatches */}
        <div className="space-y-1.5">
          <span className={sectionLabel}>Quick palettes</span>
          <div className="grid grid-cols-4 gap-2">
            {CURATED_COLOR_SWATCHES.map((sw) => {
              const active =
                resolved.colors.primary.toLowerCase() === sw.accent.toLowerCase() &&
                resolved.colors.divider.toLowerCase() === sw.divider.toLowerCase();
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() =>
                    onThemeChange((prev) => ({
                      ...prev,
                      preset: "custom",
                      colors: {
                        primary: sw.accent,
                        secondary: sw.secondary,
                        text: sw.text,
                        light: sw.light,
                        divider: sw.divider,
                        colorMode: "accent",
                      },
                    }))
                  }
                  className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-all cursor-pointer ${
                    active
                      ? "border-primary bg-primary-soft/50 ring-1 ring-primary/30"
                      : "border-border/70 bg-muted/30 hover:border-border-strong hover:bg-muted/70"
                  }`}
                >
                  <span
                    className="size-5 rounded-full border border-black/15 shadow-inner"
                    style={{ backgroundColor: sw.accent }}
                  />
                  <span className="truncate text-[10px] font-medium text-foreground-secondary max-w-full">
                    {sw.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 1-Click Accent Color */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/35 px-3 py-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground-secondary">
              Accent color
            </div>
            <div className="text-[11px] font-mono uppercase text-muted-foreground">
              {resolved.colors.primary}
            </div>
          </div>
          <label className="relative flex items-center gap-2 cursor-pointer">
            <input
              type="color"
              aria-label="Pick accent color"
              value={resolved.colors.primary}
              onChange={(e) => onThemeChange((prev) => applyAccentColor(prev, e.target.value))}
              className="size-8 rounded-lg border border-border-strong bg-card p-0.5 cursor-pointer"
            />
          </label>
        </div>

        {/* Soft ATS Contrast Warnings */}
        {health.warnings.length > 0 && (
          <div className="rounded-xl border border-warning-border bg-warning-soft/70 p-2.5 space-y-1">
            {health.warnings.map((w) => (
              <p key={w.field} className="text-[11px] leading-snug text-warning-soft-foreground">
                {w.message}
              </p>
            ))}
          </div>
        )}

        {/* Collapsible Custom 5-Color Editor */}
        <div className="border-t border-border/60 pt-2">
          <button
            type="button"
            onClick={() => setShowCustomColors((v) => !v)}
            className="flex w-full items-center justify-between py-1 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <span>Fine-tune all 5 colors</span>
            {showCustomColors ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
          </button>

          {showCustomColors && (
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-xs">
              <ColorField
                label="Name & Headings"
                value={resolved.colors.primary}
                onChange={(v) => patchColor("primary", v)}
              />
              <ColorField
                label="Subtitles & Roles"
                value={resolved.colors.secondary}
                onChange={(v) => patchColor("secondary", v)}
              />
              <ColorField
                label="Body Text"
                value={resolved.colors.text}
                onChange={(v) => patchColor("text", v)}
              />
              <ColorField
                label="Dates & Meta"
                value={resolved.colors.light}
                onChange={(v) => patchColor("light", v)}
              />
              <div className="col-span-2">
                <ColorField
                  label="Divider Rules"
                  value={resolved.colors.divider}
                  onChange={(v) => patchColor("divider", v)}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Typography */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Type className="size-4 text-primary" />
          <span>Typography</span>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-foreground-secondary">
              Body font
            </label>
            <AppSelect
              value={resolved.bodyFont}
              onValueChange={(v) =>
                patchTypography({ fontFamily: v as FontFamilyOption })
              }
              aria-label="Body font"
              options={FONT_OPTIONS}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-foreground-secondary">
              Name &amp; heading font
            </label>
            <AppSelect
              value={theme.typography.headingFontFamily || "same"}
              onValueChange={(v) =>
                patchTypography({ headingFontFamily: v as HeadingFontFamilyOption })
              }
              aria-label="Heading font"
              options={HEADING_FONT_OPTIONS}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="mb-1 block font-medium text-foreground-secondary">
                Name case
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "uppercase", label: "CAPS" },
                    { id: "title", label: "Title" },
                  ] as { id: NameCaseOption; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchTypography({ nameCase: opt.id })}
                    className={segBtn(resolved.nameCase === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-foreground-secondary">
                Heading case
              </label>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: "uppercase", label: "AB" },
                    { id: "small_caps", label: "A·B" },
                    { id: "title", label: "Ab" },
                  ] as { id: HeadingCaseOption; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={
                      opt.id === "uppercase"
                        ? "UPPERCASE"
                        : opt.id === "small_caps"
                        ? "Spaced uppercase"
                        : "Title Case"
                    }
                    onClick={() => patchTypography({ headingCase: opt.id })}
                    className={segBtn(resolved.headingCase === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Numeric Sliders */}
          <div className="space-y-3 border-t border-border/60 pt-3">
            <SliderRow
              label="Name size"
              valueDisplay={`${resolved.sizes.name.toFixed(0)} pt`}
              value={resolved.sizes.name}
              min={18}
              max={30}
              step={1}
              onChange={(v) => patchTypography({ nameSizePt: v })}
            />
            <SliderRow
              label="Body size"
              valueDisplay={`${resolved.sizes.body.toFixed(1)} pt`}
              value={resolved.sizes.body}
              min={8.5}
              max={11}
              step={0.1}
              onChange={(v) => patchTypography({ bodySizePt: Number(v.toFixed(1)) })}
            />
            <SliderRow
              label="Line height"
              valueDisplay={`${resolved.lineHeight.toFixed(2)}×`}
              value={resolved.lineHeight}
              min={1.05}
              max={1.5}
              step={0.02}
              onChange={(v) => patchTypography({ lineHeight: Number(v.toFixed(2)) })}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-muted/30 px-2.5 py-2">
      <div className="min-w-0">
        <div className="truncate text-[11px] font-medium text-foreground-secondary">
          {label}
        </div>
        <div className="font-mono text-[10px] uppercase text-muted-foreground">
          {value}
        </div>
      </div>
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="size-7 shrink-0 rounded-md border border-border-strong bg-card p-0.5 cursor-pointer"
      />
    </div>
  );
}

function SliderRow({
  label,
  valueDisplay,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  valueDisplay: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="font-medium text-foreground-secondary">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {valueDisplay}
        </span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={onChange}
        ariaLabel={label}
      />
    </div>
  );
}
