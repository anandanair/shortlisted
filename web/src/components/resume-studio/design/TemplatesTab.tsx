"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { ResumeThemeConfig } from "@/types";
import { RESUME_PRESETS, type PresetDefinition } from "@/lib/resume-presets";
import { getResumeFontMeta } from "@/lib/resume-fonts";
import { TemplateThumbnail } from "./TemplateThumbnail";

interface TemplatesTabProps {
  theme: ResumeThemeConfig;
  onApplyPreset: (config: ResumeThemeConfig) => void;
}

type CategoryId = "all" | "classic" | "modern" | "minimal" | "compact";

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "classic", label: "Classic" },
  { id: "modern", label: "Modern" },
  { id: "minimal", label: "Minimal" },
  { id: "compact", label: "Compact" },
];

const PRESET_CATEGORIES: Record<string, CategoryId[]> = {
  pure_monochrome: ["classic", "minimal"],
  classic_serif: ["classic"],
  modern_tech: ["modern"],
  executive_slate: ["classic", "modern"],
  editorial_double: ["classic"],
  minimalist_split: ["minimal", "modern"],
  emerald_accent: ["modern"],
  compact_onepager: ["compact", "minimal"],
  monospace_dev: ["modern", "minimal"],
};

function matchesCategory(preset: PresetDefinition, category: CategoryId): boolean {
  if (category === "all") return true;
  return (PRESET_CATEGORIES[preset.id] || []).includes(category);
}

export function TemplatesTab({ theme, onApplyPreset }: TemplatesTabProps) {
  const [category, setCategory] = useState<CategoryId>("all");
  const visible = RESUME_PRESETS.filter((p) => matchesCategory(p, category));

  return (
    <div className="space-y-3.5">
      {/* Compact filter chips */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Filter templates"
      >
        {CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={() => setCategory(cat.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
                active
                  ? "bg-inverse text-inverse-foreground shadow-xs"
                  : "bg-card text-muted-foreground border border-border/70 hover:text-foreground hover:border-border-strong"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Responsive studio gallery with subgrid-aligned card regions */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-3">
        {visible.map((preset) => {
          const isSelected = theme.preset === preset.id;
          const fontLabel = getResumeFontMeta(
            preset.config.typography.fontFamily
          ).label.split(" /")[0];

          return (
            <article
              key={preset.id}
              className="row-span-3 grid grid-rows-subgrid gap-y-0"
            >
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  onApplyPreset(JSON.parse(JSON.stringify(preset.config)))
                }
                className={`group row-span-3 grid grid-rows-subgrid text-left rounded-2xl border transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:hover:-translate-y-0.5 ${
                  isSelected
                    ? "border-primary bg-card shadow-md ring-2 ring-primary/25"
                    : "border-border/70 bg-card shadow-xs hover:border-border-strong hover:shadow-md"
                }`}
              >
                {/* Recessed paper mat */}
                <div className="relative rounded-t-2xl bg-muted/75 p-3 pb-2.5">
                  <TemplateThumbnail
                    config={preset.config}
                    className="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.025] motion-safe:group-hover:shadow-lg"
                  />

                  {isSelected && (
                    <span
                      className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
                      aria-label="Selected template"
                    >
                      <Check className="size-3 stroke-[3]" />
                    </span>
                  )}

                  {preset.id === "pure_monochrome" && (
                    <span className="absolute bottom-4 left-4 rounded-full bg-inverse/90 px-2 py-0.5 text-[10px] font-semibold text-inverse-foreground shadow-sm backdrop-blur-xs">
                      Default
                    </span>
                  )}
                </div>

                {/* Title row */}
                <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="size-2.5 shrink-0 rounded-full ring-1 ring-black/15"
                      style={{ backgroundColor: preset.accentColor }}
                      aria-hidden
                    />
                    <span className="truncate text-xs font-semibold text-foreground">
                      {preset.name}
                    </span>
                  </div>
                </div>

                {/* Compact descriptor */}
                <div className="flex items-center justify-between gap-2 px-3 pt-1 pb-3">
                  <span className="truncate text-[11px] text-muted-foreground">
                    {fontLabel}
                  </span>
                  <span
                    className={`shrink-0 text-[10px] font-semibold transition-opacity ${
                      isSelected
                        ? "text-primary opacity-100"
                        : "text-muted-foreground opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    {isSelected ? "Active" : "Use →"}
                  </span>
                </div>
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
