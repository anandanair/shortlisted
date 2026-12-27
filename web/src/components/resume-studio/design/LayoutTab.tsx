"use client";

import {
  AlignCenter,
  AlignLeft,
  Columns2,
  FileText,
  Layers,
  List,
  Tag,
} from "lucide-react";
import type {
  BulletSymbolOption,
  ContactSeparatorOption,
  DatePlacementOption,
  DateSeparatorOption,
  DividerStyleOption,
  EntryHeaderLayoutOption,
  HeaderStyleOption,
  HeadingStyleOption,
  MarginsOption,
  PageSizeOption,
  ResumeThemeConfig,
  SkillsLayoutOption,
  SkillsSeparatorOption,
} from "@/types";
import {
  getPresetMargins,
  normalizeThemeConfig,
  ptToInches,
} from "@/lib/resume-theme-utils";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

interface LayoutTabProps {
  theme: ResumeThemeConfig;
  onThemeChange: (updater: (prev: ResumeThemeConfig) => ResumeThemeConfig) => void;
}

const HEADING_OPTIONS: { id: HeadingStyleOption; label: string }[] = [
  { id: "underline", label: "Underline" },
  { id: "top_bottom_rule", label: "Top & Bottom" },
  { id: "short_accent_rule", label: "Short Bar" },
  { id: "double_rule", label: "Double Rule" },
  { id: "left_bar", label: "Left Pillar" },
  { id: "shaded_pill", label: "Shaded Band" },
  { id: "borderless", label: "Borderless" },
];

function segBtn(active: boolean) {
  return `rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
    active
      ? "border-primary bg-primary-soft text-primary-soft-foreground font-semibold"
      : "border-border bg-card text-foreground-secondary hover:bg-muted"
  }`;
}

export function LayoutTab({ theme, onThemeChange }: LayoutTabProps) {
  const resolved = normalizeThemeConfig(theme);
  const isBorderless = resolved.headingStyle === "borderless";
  const hasRuleControls =
    !isBorderless &&
    resolved.headingStyle !== "left_bar" &&
    resolved.headingStyle !== "shaded_pill";

  const patchLayout = (patch: Partial<ResumeThemeConfig["layout"]>) => {
    onThemeChange((prev) => ({
      ...prev,
      preset: "custom",
      layout: { ...prev.layout, ...patch },
    }));
  };

  const applyMarginPreset = (preset: MarginsOption) => {
    const m = getPresetMargins(preset);
    patchLayout({
      margins: preset,
      marginTopPt: m.top,
      marginBottomPt: m.bottom,
      marginLeftPt: m.left,
      marginRightPt: m.right,
    });
  };

  return (
    <div className="space-y-3">
      {/* Page & Spacing */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3.5 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <FileText className="size-4 text-primary" />
          <span>Page &amp; Spacing</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: "letter", label: "US Letter", sub: "8.5 × 11″" },
              { id: "a4", label: "A4", sub: "210 × 297 mm" },
            ] as { id: PageSizeOption; label: string; sub: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => patchLayout({ pageSize: opt.id })}
              className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                resolved.pageSize === opt.id
                  ? "border-primary bg-primary-soft/60 text-primary-soft-foreground ring-1 ring-primary/30"
                  : "border-border bg-card text-foreground-secondary hover:bg-muted"
              }`}
            >
              <div className="text-xs font-semibold">{opt.label}</div>
              <div className="text-[10px] opacity-75">{opt.sub}</div>
            </button>
          ))}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-medium text-foreground-secondary">Margins</span>
            <div className="flex gap-1">
              {(["compact", "normal", "wide"] as MarginsOption[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => applyMarginPreset(m)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize cursor-pointer transition-colors ${
                    theme.layout.margins === m
                      ? "border-primary bg-primary-soft text-primary-soft-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2.5">
            <SliderRow
              label="Top & bottom"
              valueDisplay={ptToInches(resolved.margins.top)}
              value={resolved.margins.top}
              min={21.6}
              max={72}
              step={1.8}
              onChange={(v) =>
                patchLayout({
                  marginTopPt: Number(v.toFixed(1)),
                  marginBottomPt: Number(v.toFixed(1)),
                })
              }
            />
            <SliderRow
              label="Left & right"
              valueDisplay={ptToInches(resolved.margins.left)}
              value={resolved.margins.left}
              min={21.6}
              max={72}
              step={1.8}
              onChange={(v) =>
                patchLayout({
                  marginLeftPt: Number(v.toFixed(1)),
                  marginRightPt: Number(v.toFixed(1)),
                })
              }
            />
          </div>
        </div>

        <div className="space-y-2.5 border-t border-border/60 pt-3">
          <SliderRow
            label="Section gap"
            valueDisplay={`${resolved.sectionGapPt} pt`}
            value={resolved.sectionGapPt}
            min={4}
            max={20}
            step={1}
            onChange={(v) => patchLayout({ sectionGapPt: v })}
          />
          <SliderRow
            label="Entry gap"
            valueDisplay={`${resolved.entryGapPt} pt`}
            value={resolved.entryGapPt}
            min={2}
            max={16}
            step={1}
            onChange={(v) => patchLayout({ entryGapPt: v })}
          />
          <SliderRow
            label="Bullet gap"
            valueDisplay={`${resolved.bulletGapPt} pt`}
            value={resolved.bulletGapPt}
            min={0}
            max={8}
            step={0.5}
            onChange={(v) => patchLayout({ bulletGapPt: Number(v.toFixed(1)) })}
          />
        </div>
      </section>

      {/* Header */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <AlignLeft className="size-4 text-primary" />
          <span>Header</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "stacked_left", label: "Left", icon: AlignLeft },
              { id: "stacked_center", label: "Centered", icon: AlignCenter },
              { id: "split_twocol", label: "Split 2-Col", icon: Columns2 },
            ] as { id: HeaderStyleOption; label: string; icon: typeof AlignLeft }[]
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() =>
                patchLayout({
                  headerStyle: id,
                  headerAlignment: id === "stacked_center" ? "center" : "left",
                })
              }
              className={`flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-medium transition-colors cursor-pointer ${
                resolved.headerStyle === id
                  ? "border-primary bg-primary-soft text-primary-soft-foreground font-semibold"
                  : "border-border bg-card text-foreground-secondary hover:bg-muted"
              }`}
            >
              <Icon className="size-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 items-center pt-1">
          <div>
            <label className="mb-1 block font-medium text-foreground-secondary">
              Contact separator
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(["|", "•", "·"] as ContactSeparatorOption[]).map((sep) => (
                <button
                  key={sep}
                  type="button"
                  onClick={() => patchLayout({ contactSeparator: sep })}
                  className={segBtn(resolved.contactSeparator === sep)}
                >
                  {sep}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 pt-4 cursor-pointer">
            <span className="font-medium text-foreground-secondary">
              Bottom rule
            </span>
            <Switch
              checked={resolved.showHeaderDivider}
              onCheckedChange={(checked) =>
                patchLayout({ showHeaderDivider: Boolean(checked) })
              }
            />
          </label>
        </div>
      </section>

      {/* Headings & Dividers */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Layers className="size-4 text-primary" />
          <span>Headings &amp; Dividers</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {HEADING_OPTIONS.map((opt) => {
            const active = resolved.headingStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => patchLayout({ headingStyle: opt.id })}
                className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                  active
                    ? "border-primary bg-primary-soft/55 ring-1 ring-primary/30"
                    : "border-border bg-card hover:border-border-strong hover:bg-muted/50"
                }`}
              >
                <HeadingMiniPreview style={opt.id} color={resolved.colors.primary} divider={resolved.colors.divider} />
                <div className="mt-1.5 text-[11px] font-semibold text-foreground">
                  {opt.label}
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-3 border-t border-border/60 pt-3">
          <label className={`flex items-center justify-between gap-2 ${hasRuleControls ? "cursor-pointer" : "opacity-50"}`}>
            <span className="font-medium text-foreground-secondary">
              Section rule lines
            </span>
            <Switch
              disabled={!hasRuleControls}
              checked={hasRuleControls && resolved.showDividers}
              onCheckedChange={(checked) =>
                patchLayout({ showDividers: Boolean(checked) })
              }
            />
          </label>

          {hasRuleControls && resolved.showDividers && (
            <>
              <SliderRow
                label="Line thickness"
                valueDisplay={`${resolved.dividerThickness.toFixed(2)} pt`}
                value={resolved.dividerThickness}
                min={0.5}
                max={2.5}
                step={0.25}
                onChange={(v) => patchLayout({ dividerThickness: v })}
              />

              <div>
                <label className="mb-1 block font-medium text-foreground-secondary">
                  Line style
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["solid", "dashed", "dotted"] as DividerStyleOption[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => patchLayout({ dividerStyle: st })}
                      className={`${segBtn(resolved.dividerStyle === st)} capitalize`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Entry Formatting */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <List className="size-4 text-primary" />
          <span>Entries &amp; Bullets</span>
        </div>

        <div>
          <label className="mb-1 block font-medium text-foreground-secondary">
            Entry header order
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: "title_first", label: "Title first" },
                { id: "company_first", label: "Company first" },
                { id: "compact_inline", label: "1-Line" },
              ] as { id: EntryHeaderLayoutOption; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => patchLayout({ entryHeaderLayout: opt.id })}
                className={segBtn(resolved.entryHeaderLayout === opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block font-medium text-foreground-secondary">
              Dates
            </label>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: "right", label: "Right" },
                  { id: "inline", label: "Inline" },
                ] as { id: DatePlacementOption; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchLayout({ datePlacement: opt.id })}
                  className={segBtn(resolved.datePlacement === opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-foreground-secondary">
              Date separator
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(["–", "-", "to"] as DateSeparatorOption[]).map((sep) => (
                <button
                  key={sep}
                  type="button"
                  onClick={() => patchLayout({ dateSeparator: sep })}
                  className={segBtn(resolved.dateSeparator === sep)}
                >
                  {sep}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 items-center">
          <div>
            <label className="mb-1 block font-medium text-foreground-secondary">
              Bullet symbol
            </label>
            <div className="grid grid-cols-4 gap-1">
              {(["•", "–", "▪", "▸"] as BulletSymbolOption[]).map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => patchLayout({ bulletSymbol: sym })}
                  className={segBtn(resolved.bulletSymbol === sym)}
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 pt-4 cursor-pointer">
            <span className="font-medium text-foreground-secondary">
              &ldquo;Technologies:&rdquo; label
            </span>
            <Switch
              checked={resolved.showTechnologiesLabel}
              onCheckedChange={(checked) =>
                patchLayout({ showTechnologiesLabel: Boolean(checked) })
              }
            />
          </label>
        </div>
      </section>

      {/* Skills */}
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Tag className="size-4 text-primary" />
          <span>Skills Layout</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: "grid_3col", label: "3-Column Grid" },
              { id: "grid_2col", label: "2-Column Grid" },
              { id: "inline_wrap", label: "Inline List" },
              { id: "chips", label: "Soft Chips" },
            ] as { id: SkillsLayoutOption; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => patchLayout({ skillsLayout: opt.id })}
              className={segBtn(resolved.skillsLayout === opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {resolved.skillsLayout === "inline_wrap" && (
          <div>
            <label className="mb-1 block font-medium text-foreground-secondary">
              Inline separator
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(["•", ",", "|"] as SkillsSeparatorOption[]).map((sep) => (
                <button
                  key={sep}
                  type="button"
                  onClick={() => patchLayout({ skillsSeparator: sep })}
                  className={segBtn(resolved.skillsSeparator === sep)}
                >
                  {sep}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function HeadingMiniPreview({
  style,
  color,
  divider,
}: {
  style: HeadingStyleOption;
  color: string;
  divider: string;
}) {
  return (
    <div className="light rounded-md border border-border/60 bg-card px-2 py-1.5">
      {style === "left_bar" && (
        <div className="pl-1.5" style={{ borderLeft: `2.5px solid ${color}` }}>
          <div className="h-1.5 w-12 rounded-xs" style={{ backgroundColor: color }} />
        </div>
      )}
      {style === "shaded_pill" && (
        <div className="rounded-xs px-1.5 py-1" style={{ backgroundColor: `${color}1A` }}>
          <div className="h-1.5 w-12 rounded-xs" style={{ backgroundColor: color }} />
        </div>
      )}
      {style === "top_bottom_rule" && (
        <div
          className="py-1"
          style={{
            borderTop: `1px solid ${divider}`,
            borderBottom: `1px solid ${divider}`,
          }}
        >
          <div className="h-1.5 w-12 rounded-xs" style={{ backgroundColor: color }} />
        </div>
      )}
      {style === "short_accent_rule" && (
        <div className="space-y-1">
          <div className="h-1.5 w-12 rounded-xs" style={{ backgroundColor: color }} />
          <div className="h-0.5 w-6" style={{ backgroundColor: divider }} />
        </div>
      )}
      {style === "double_rule" && (
        <div className="pb-1" style={{ borderBottom: `3px double ${divider}` }}>
          <div className="h-1.5 w-12 rounded-xs" style={{ backgroundColor: color }} />
        </div>
      )}
      {style === "borderless" && (
        <div className="py-0.5">
          <div className="h-1.5 w-12 rounded-xs" style={{ backgroundColor: color }} />
        </div>
      )}
      {style === "underline" && (
        <div className="pb-1" style={{ borderBottom: `1px solid ${divider}` }}>
          <div className="h-1.5 w-12 rounded-xs" style={{ backgroundColor: color }} />
        </div>
      )}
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
      <div className="flex items-center justify-between mb-0.5">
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
