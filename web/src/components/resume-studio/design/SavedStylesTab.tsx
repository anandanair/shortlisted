"use client";

import { useState } from "react";
import { Bookmark, Check, Copy, Loader2, Plus, Trash2 } from "lucide-react";
import type { ResumeStyleSetting } from "@/types";
import { getResumeFontMeta } from "@/lib/resume-fonts";

interface SavedStylesTabProps {
  savedPresets: ResumeStyleSetting[];
  selectedPersonaId: string | null;
  onSelectPersona: (preset: ResumeStyleSetting) => void;
  onActivatePersona: (preset: ResumeStyleSetting) => void;
  onDeletePersona: (id: string, name: string) => void;
  onSaveAsNewPersona: (name: string) => void;
  isSavingPersona: boolean;
  showPersonaManagement: boolean;
}

export function SavedStylesTab({
  savedPresets,
  selectedPersonaId,
  onSelectPersona,
  onActivatePersona,
  onDeletePersona,
  onSaveAsNewPersona,
  isSavingPersona,
  showPersonaManagement,
}: SavedStylesTabProps) {
  const [newName, setNewName] = useState("");

  const handleSave = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onSaveAsNewPersona(trimmed);
    setNewName("");
  };

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Bookmark className="size-4 text-primary" />
          <span>Saved styles</span>
        </div>
        <span className="text-[11px] tabular-nums text-subtle-foreground">
          {savedPresets.length} saved
        </span>
      </div>

      {savedPresets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/30 p-5 text-center text-xs text-muted-foreground">
          No saved styles yet.
        </div>
      ) : (
        <div className="space-y-2">
          {savedPresets.map((sp) => {
            const isActive = showPersonaManagement && sp.is_active;
            const isSelected = selectedPersonaId === sp.id;
            const fontLabel = getResumeFontMeta(
              sp.theme_config?.typography?.fontFamily
            ).label;
            const primary = sp.theme_config?.colors?.primary || "#000000";
            const pageLabel =
              sp.theme_config?.layout?.pageSize === "a4" ? "A4" : "Letter";

            return (
              <div
                key={sp.id}
                onClick={() => onSelectPersona(sp)}
                className={`rounded-xl border p-3 transition-all cursor-pointer ${
                  isSelected
                    ? "border-primary bg-primary-soft/45 ring-1 ring-primary/25"
                    : "border-border/70 bg-card hover:border-border-strong hover:bg-muted/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="size-6 shrink-0 rounded-lg border border-black/15 shadow-xs"
                      style={{ backgroundColor: primary }}
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {sp.name}
                        </span>
                        {isActive && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-success-border bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success-soft-foreground">
                            <Check className="size-2.5 stroke-[3]" />
                            Default
                          </span>
                        )}
                        {isSelected && (
                          <span className="rounded-full bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {fontLabel} · {pageLabel}
                      </div>
                    </div>
                  </div>

                  {showPersonaManagement && (
                    <div
                      className="flex shrink-0 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!sp.is_active && (
                        <button
                          type="button"
                          onClick={() => onActivatePersona(sp)}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-[11px] font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/50 hover:text-primary-soft-foreground cursor-pointer"
                          title="Use this style for new tailored resumes"
                        >
                          <Check className="size-3" />
                          <span>Default</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSaveAsNewPersona(`${sp.name} copy`)}
                        className="rounded-lg p-1.5 text-subtle-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
                        title="Duplicate style"
                        aria-label={`Duplicate ${sp.name}`}
                      >
                        <Copy className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (sp.id) onDeletePersona(sp.id, sp.name);
                        }}
                        className="rounded-lg p-1.5 text-subtle-foreground transition-colors hover:bg-danger-soft hover:text-danger cursor-pointer"
                        title="Delete style"
                        aria-label={`Delete ${sp.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showPersonaManagement && (
        <div className="flex items-center gap-2 border-t border-border/60 pt-3">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSave();
            }}
            placeholder="Name current design…"
            className="flex-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground placeholder:text-subtle-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
          <button
            type="button"
            disabled={isSavingPersona || !newName.trim()}
            onClick={handleSave}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {isSavingPersona ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Plus className="size-3.5" />
            )}
            <span>Save</span>
          </button>
        </div>
      )}
    </section>
  );
}
