"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  LayoutGrid,
  Palette,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import type { ResumeStyleSetting, ResumeThemeConfig } from "@/types";
import { DEFAULT_THEME_CONFIG, findPresetById } from "@/lib/resume-presets";
import { getResumeFontMeta } from "@/lib/resume-fonts";
import { evaluateThemeAtsHealth } from "@/lib/resume-theme-utils";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { TemplatesTab } from "./TemplatesTab";
import { StyleTab } from "./StyleTab";
import { LayoutTab } from "./LayoutTab";
import { SavedStylesTab } from "./SavedStylesTab";

type DesignTab = "templates" | "style" | "layout" | "saved";

export interface DesignControlsProps {
  theme: ResumeThemeConfig;
  onThemeChange: (updater: (prev: ResumeThemeConfig) => ResumeThemeConfig) => void;
  savedPresets: ResumeStyleSetting[];
  selectedPersonaId: string | null;
  onSelectPersona: (preset: ResumeStyleSetting) => void;
  onActivatePersona: (preset: ResumeStyleSetting) => void;
  onDeletePersona: (id: string, name: string) => void;
  onSaveAsNewPersona: (name: string) => void;
  isSavingPersona: boolean;
  showPersonaManagement?: boolean;
}

const TABS: { id: DesignTab; label: string; icon: typeof LayoutGrid }[] = [
  { id: "templates", label: "Templates", icon: LayoutGrid },
  { id: "style", label: "Style", icon: Palette },
  { id: "layout", label: "Layout", icon: SlidersHorizontal },
  { id: "saved", label: "Saved", icon: Bookmark },
];

export function DesignControls({
  theme,
  onThemeChange,
  savedPresets,
  selectedPersonaId,
  onSelectPersona,
  onActivatePersona,
  onDeletePersona,
  onSaveAsNewPersona,
  isSavingPersona,
  showPersonaManagement = true,
}: DesignControlsProps) {
  const [subTab, setSubTab] = useState<DesignTab>("templates");
  const health = evaluateThemeAtsHealth(theme);
  const selectedPersona = savedPresets.find((p) => p.id === selectedPersonaId);
  const activeTemplateName =
    findPresetById(theme.preset)?.name ||
    (theme.preset === "custom" ? "Custom style" : theme.preset);
  const fontLabel = getResumeFontMeta(theme.typography.fontFamily).label.split(" /")[0];

  const handleResetToTemplate = () => {
    const base =
      selectedPersona?.theme_config ||
      findPresetById(theme.preset)?.config ||
      DEFAULT_THEME_CONFIG;
    onThemeChange(() => JSON.parse(JSON.stringify(base)));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Flush fixed header — never scrolls, never lets cards bleed above it */}
      <div className="shrink-0 border-b border-border/70 bg-card/90 px-3 py-2.5 backdrop-blur-md sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <div
            className={`${segmentTrack} min-w-0 overflow-x-auto`}
            role="tablist"
            aria-label="Design sections"
          >
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`design-tab-${id}`}
                role="tab"
                type="button"
                aria-selected={subTab === id}
                onClick={() => setSubTab(id)}
                className={`${segmentItem(subTab === id)} shrink-0`}
              >
                <Icon className={`size-3.5 ${subTab === id ? "text-primary" : ""}`} />
                <span>{label}</span>
                {id === "saved" && savedPresets.length > 0 && (
                  <span className="text-[10px] tabular-nums opacity-70">
                    {savedPresets.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {theme.preset === "custom" && (
              <button
                type="button"
                onClick={handleResetToTemplate}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
                title={
                  selectedPersona
                    ? `Reset to "${selectedPersona.name}"`
                    : "Reset to default Pure Monochrome"
                }
              >
                <RotateCcw className="size-3" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}

            <span
              className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold ${
                health.status === "great"
                  ? "border-success-border bg-success-soft text-success-soft-foreground"
                  : "border-warning-border bg-warning-soft text-warning-soft-foreground"
              }`}
              title={
                health.status === "great"
                  ? "Single-column, selectable text, readable contrast"
                  : health.warnings.map((w) => w.message).join(" ")
              }
            >
              {health.status === "great" ? (
                <CheckCircle2 className="size-3" />
              ) : (
                <AlertTriangle className="size-3" />
              )}
              <span className="hidden xl:inline">
                {health.status === "great" ? "ATS ready" : "Check contrast"}
              </span>
            </span>
          </div>
        </div>

        <div className="mt-1.5 flex items-center justify-between px-0.5 text-[11px] text-muted-foreground">
          <span className="truncate font-medium text-foreground-secondary">
            {activeTemplateName}
          </span>
          <span className="shrink-0 tabular-nums">
            {theme.layout.pageSize === "a4" ? "A4" : "US Letter"} · {fontLabel}
          </span>
        </div>
      </div>

      {/* Independent scrollable panel body */}
      <div
        role="tabpanel"
        aria-labelledby={`design-tab-${subTab}`}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-3 pb-24 sm:p-4 sm:pb-24"
        style={{ scrollbarGutter: "stable" }}
      >
        {subTab === "templates" && (
          <TemplatesTab
            theme={theme}
            onApplyPreset={(config) => onThemeChange(() => config)}
          />
        )}

        {subTab === "style" && (
          <StyleTab theme={theme} onThemeChange={onThemeChange} />
        )}

        {subTab === "layout" && (
          <LayoutTab theme={theme} onThemeChange={onThemeChange} />
        )}

        {subTab === "saved" && (
          <SavedStylesTab
            savedPresets={savedPresets}
            selectedPersonaId={selectedPersonaId}
            onSelectPersona={onSelectPersona}
            onActivatePersona={onActivatePersona}
            onDeletePersona={onDeletePersona}
            onSaveAsNewPersona={onSaveAsNewPersona}
            isSavingPersona={isSavingPersona}
            showPersonaManagement={showPersonaManagement}
          />
        )}
      </div>
    </div>
  );
}
