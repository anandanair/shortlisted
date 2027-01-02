import type { SiteDefinition } from "../definition";
import arbeitnow from "./arbeitnow.json";
import freshRemoteRoles from "./fresh_remote_roles.json";
import remoteOk from "./remote_ok.json";

/** The job sites that are described as data, in the order the plan shows them. A new one is added here. */
export const DEFINITIONS = {
  remote_ok: remoteOk as SiteDefinition,
  arbeitnow: arbeitnow as SiteDefinition,
  fresh_remote_roles: freshRemoteRoles as SiteDefinition,
};

export type DefinedSiteId = keyof typeof DEFINITIONS;
export const DEFINED_SITES = Object.keys(DEFINITIONS) as DefinedSiteId[];
