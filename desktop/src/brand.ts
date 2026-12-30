/**
 * App name and pre-rename identifiers for the desktop shell. Mirrors web/src/lib/brand.ts.
 * TODO(rename cleanup, after 2027-06-21): drop the legacy fallbacks once old installs have updated.
 */
export const APP_NAME = "Shortlisted";
export const APP_TAGLINE = "Your AI job search agent";
export const LEGACY_APP_NAME = "JobTrack";

/**
 * Kept from before the rename on purpose: electron-builder derives the NSIS upgrade GUID from
 * the appId, and Windows ties notifications to this AppUserModelID. Changing it would install
 * a second copy instead of upgrading. Must match `appId` in electron-builder.yml.
 * scripts/build-desktop-main.mjs fills in the variable, and only for the trial app of
 * scripts/test-build.mjs: with the same ID it would take over the real app's start at login.
 */
export const APP_USER_MODEL_ID = process.env.SHORTLISTED_DESKTOP_APP_ID || "com.jobtrack.app";

export const UPSTREAM_RELEASES_URL = "https://github.com/anandanair/shortlisted/releases/latest";

export const META_DIR_NAME = ".shortlisted";
export const LEGACY_META_DIR_NAME = ".jobtrack";

