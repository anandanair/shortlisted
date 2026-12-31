import { careersFuture } from "./careers-future";
import { companyPages } from "./company-pages";
import { linkedIn } from "./linkedin";
import type { SiteId } from "./registry";
import { remoteOk } from "./remote-ok";
import type { JobSource } from "./source";

export const JOB_SOURCES: Record<SiteId, JobSource> = {
  linkedin: linkedIn,
  careers_future: careersFuture,
  remote_ok: remoteOk,
  ats: companyPages,
};
