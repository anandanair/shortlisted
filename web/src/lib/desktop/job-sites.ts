"use client";

import { useSyncExternalStore } from "react";

/** The job site open inside the desktop app (desktop/src/jobSites.ts sends it). */
export interface JobSiteState {
  url: string;
  host: string;
  secure: boolean;
  canGoBack: boolean;
  loading: boolean;
  /** The page couldn't be loaded; the site is hidden and the app shows a message. */
  failed: boolean;
}

/** Job sites inside the desktop app's window. */
export interface JobSitesBridge {
  /** False when the app can't show the address. */
  open: (url: string) => Promise<boolean>;
  getState: () => Promise<JobSiteState | null>;
  onState: (cb: (state: JobSiteState | null) => void) => () => void;
  setBounds: (bounds: { x: number; y: number; width: number; height: number }) => void;
  back: () => void;
  reload: () => void;
  close: () => void;
  /** Goes on in the user's browser, and remembers that for the site. */
  openInBrowser: () => void;
  getSitesInBrowser: () => Promise<string[]>;
  resetSitesInBrowser: () => Promise<void>;
  signOut: () => Promise<void>;
}

/** Undefined in a normal browser and on a phone, where job sites open in a new tab. */
export function jobSitesBridge(): JobSitesBridge | undefined {
  return typeof window === "undefined" ? undefined : window.shortlistedDesktop?.jobSites;
}

/** True in the desktop app, once the page runs there (the server can't know). */
export function useJobSitesInside(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => jobSitesBridge() !== undefined,
    () => false,
  );
}
