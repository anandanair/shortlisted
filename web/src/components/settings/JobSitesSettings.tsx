"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { jobSitesBridge, useJobSitesInside } from "@/lib/desktop/job-sites";
import { SettingsCard, SettingsSectionHeader } from "./SettingsPrimitives";

const actionButton =
  "inline-flex shrink-0 items-center rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

/** Settings → Applying: job sites that open inside the desktop app. Saved on this computer only. */
export function JobSitesSettings() {
  const inside = useJobSitesInside();
  const confirm = useConfirm();
  const [sites, setSites] = useState<string[] | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    jobSitesBridge()
      ?.getSitesInBrowser()
      .then(setSites, () => setSites([]));
  }, []);

  const reset = async () => {
    try {
      await jobSitesBridge()?.resetSitesInBrowser();
      setSites([]);
      toast.success("All job sites open inside Shortlisted again");
    } catch {
      toast.error("Couldn't reset this. Try again.");
    }
  };

  const signOut = async () => {
    const confirmed = await confirm({
      title: "Sign out of job sites?",
      description: "You'll have to sign in again on every job site you used inside Shortlisted. Your browser keeps its own sign-ins.",
      confirmLabel: "Sign out",
    });
    if (!confirmed) return;
    setSigningOut(true);
    try {
      await jobSitesBridge()?.signOut();
      toast.success("Signed out of job sites");
    } catch {
      toast.error("Couldn't sign out. Try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="space-y-5">
      <SettingsSectionHeader title="Applying" />
      {!inside ? (
        <SettingsCard className="text-sm text-muted-foreground">
          These settings are for the desktop app. Here, job sites open in a new tab.
        </SettingsCard>
      ) : (
        <>
          <SettingsCard className="flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold text-foreground">Sites that open in your browser</p>
              <p className="text-sm text-muted-foreground wrap-anywhere">
                {sites?.length
                  ? sites.join(", ")
                  : "None. To add one, press \"Open in my browser\" while its site is open."}
              </p>
            </div>
            <button type="button" onClick={reset} disabled={!sites?.length} className={actionButton}>
              Open inside again
            </button>
          </SettingsCard>
          <SettingsCard className="flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold text-foreground">Sign-ins on job sites</p>
              <p className="text-sm text-muted-foreground">
                Kept on this computer only, and not in your backups.
              </p>
            </div>
            <button type="button" onClick={signOut} disabled={signingOut} className={actionButton}>
              {signingOut ? "Signing out…" : "Sign out of job sites"}
            </button>
          </SettingsCard>
        </>
      )}
    </div>
  );
}
