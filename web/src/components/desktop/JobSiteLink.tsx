"use client";

import type { ComponentProps } from "react";
import { jobSitesBridge } from "@/lib/desktop/job-sites";

/**
 * A link to a job's form or post. The desktop app opens it inside its own window; everywhere else
 * it is a normal link to a new tab.
 */
export default function JobSiteLink({ href, onClick, ...props }: ComponentProps<"a"> & { href: string }) {
  return (
    <a
      {...props}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        onClick?.(event);
        const jobSites = jobSitesBridge();
        if (!jobSites || event.defaultPrevented) return;
        event.preventDefault();
        const openOutside = () => window.open(href, "_blank", "noopener,noreferrer");
        jobSites.open(href).then((opened) => {
          if (!opened) openOutside();
        }, openOutside);
      }}
    />
  );
}
