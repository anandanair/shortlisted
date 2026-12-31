import { perSite, SITES, type Site } from "@/lib/scraper/sources/registry";
import { resolveGeoLocation } from "@/lib/setup/geoLocations";
import { coversPlace } from "./countries";
import { SOURCE_REASONS } from "./from-settings";
import type { PlanSource, SearchPlan } from "./types";
import { sanitizePlan } from "./validate";

const OFF_REASONS = perSite((site) => site.offReason);

/**
 * The job sites for a plan, with why each is on or off. Sites without jobs in its place are left out.
 * A site the user already has keeps its switch. One that is missing starts on when it suits the plan,
 * but only in a new plan, or when `from` (the plan before this change) was for a place it doesn't
 * cover. In any other plan it is new to the app, and stays off until the user switches it on.
 */
export function planSources(plan: SearchPlan, { from, remoteSiteFits = false }: { from?: SearchPlan; remoteSiteFits?: boolean } = {}): PlanSource[] {
  const place = plan.locations[0]?.name;
  const isNew = plan.sources.length === 0;
  const suits = (site: Site) => (site.id === "ats" ? plan.companies.length > 0 : !site.remoteOnly || remoteSiteFits);
  return SITES.filter((site) => coversPlace(site.id, place)).map((site) => {
    const { id } = site;
    const moved = from !== undefined && !coversPlace(id, from.locations[0]?.name);
    const enabled = plan.sources.find((s) => s.id === id)?.enabled ?? ((isNew || moved) && suits(site));
    return { id, enabled, reason: (!enabled && OFF_REASONS[id]) || SOURCE_REASONS[id] };
  });
}

/** A saved plan as the app shows it: with the sites that came to the app later, switched off. */
export function withNewSites(plan: SearchPlan): SearchPlan {
  if (plan.sources.length === 0) return plan;
  return { ...plan, sources: planSources(plan).map((site) => plan.sources.find((s) => s.id === site.id) ?? site) };
}

/**
 * Cleans a plan from a form or the AI for saving: known place, and only sites that can work there.
 * `from` is the plan before a change that may have moved it to another place.
 */
export function preparePlan(raw: unknown, from?: SearchPlan): SearchPlan {
  const plan = sanitizePlan(raw);
  plan.locations = plan.locations.map((l) => {
    const place = resolveGeoLocation(l.name, l.geoId);
    return { ...l, name: place.name, geoId: place.geoId };
  });
  plan.sources = planSources(plan, { from });
  return plan;
}
