import { appEnv } from "@/lib/env-compat";

/**
 * SHORTLISTED_BACKGROUND_RUNS=off: this copy never looks for jobs by itself. For a development
 * copy next to an installed app, so the two don't both search and pay for AI. It stops the hourly
 * task and the search after a server start, whatever app_settings.automation_mode says (data
 * copied from the installed app has the schedule switched on). Searches the user starts still run.
 */
export function backgroundRunsOff(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const value = appEnv("BACKGROUND_RUNS", env)?.trim().toLowerCase() ?? "";
  return ["off", "0", "false", "no"].includes(value);
}
