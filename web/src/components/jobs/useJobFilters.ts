"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SITES, type Site } from "@/lib/scraper/sources/registry";

export interface FilterOption {
  value: string;
  label: string;
}

/** Sites that only offer lists of their newest jobs come last. */
const isFeed = (site: Site) => site.searchedBy === "tags";

export const PROVIDER_OPTIONS: FilterOption[] = [
  { value: "all", label: "All sources" },
  ...[...SITES.filter((site) => !isFeed(site)), ...SITES.filter(isFeed)].flatMap((site) => site.sources.map(({ id, name }) => ({ value: id, label: name }))),
  { value: "imported", label: "Added by you" },
];

export const INTEREST_OPTIONS: FilterOption[] = [
  { value: "all", label: "Not decided" },
  { value: "false", label: "Not for me" },
];

export interface JobFilters {
  provider: string;
  interest: string;
  minScore: string;
  maxScore: string;
}

export const NO_FILTERS: JobFilters = { provider: "all", interest: "all", minScore: "0", maxScore: "100" };

/** Writes the filters into the URL's parameters. "All" and 0 to 100 mean no filter at all. */
export function withFilters(current: URLSearchParams, filters: JobFilters): URLSearchParams {
  const params = new URLSearchParams(current.toString());
  for (const name of ["provider", "interest"] as const) {
    if (filters[name] === "all") params.delete(name);
    else params.set(name, filters[name]);
  }
  const min = Math.max(0, Math.min(100, parseInt(filters.minScore) || 0));
  const max = Math.max(0, Math.min(100, parseInt(filters.maxScore) || 100));
  if (min <= 0 && max >= 100) {
    params.delete("minScore");
    params.delete("maxScore");
  } else {
    params.set("minScore", String(min));
    params.set("maxScore", String(max));
  }
  params.delete("page");
  return params;
}

/** The Jobs filters: what's chosen in the form, what's active in the URL, apply and reset. */
export function useJobFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const active: JobFilters = {
    provider: searchParams.get("provider") || "all",
    interest: searchParams.get("interest") || "all",
    minScore: searchParams.get("minScore") || "0",
    maxScore: searchParams.get("maxScore") || "100",
  };
  const activeKey = JSON.stringify(active);
  const [draft, setDraft] = useState(active);
  const [draftFor, setDraftFor] = useState(activeKey);
  // The URL changed (applied, Back, another list): show what's active now.
  if (draftFor !== activeKey) {
    setDraftFor(activeKey);
    setDraft(active);
  }

  const activeLabels: string[] = [];
  if (active.provider !== "all")
    activeLabels.push(PROVIDER_OPTIONS.find((o) => o.value === active.provider)?.label ?? "Source");
  if (active.interest === "false")
    activeLabels.push(INTEREST_OPTIONS.find((o) => o.value === active.interest)?.label ?? "Interest");
  if (active.minScore !== "0" || active.maxScore !== "100")
    activeLabels.push(`Score: ${active.minScore}-${active.maxScore}`);

  const apply = (filters: JobFilters) => {
    const query = withFilters(new URLSearchParams(searchParams.toString()), filters).toString();
    router.push(query ? `?${query}` : window.location.pathname);
  };

  return {
    draft,
    change: (part: Partial<JobFilters>) => setDraft((prev) => ({ ...prev, ...part })),
    activeLabels,
    apply: () => apply(draft),
    reset: () => {
      setDraft(NO_FILTERS);
      apply(NO_FILTERS);
    },
  };
}
