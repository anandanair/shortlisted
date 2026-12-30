/**
 * Development only: replaces this checkout's local database with a copy of the installed app's.
 *
 *   npm run dev:pull-data                     # from the installed desktop (or portable) app
 *   npm run dev:pull-data -- --from <folder>  # from another data folder
 *
 * One way: the installed app is only asked for a backup, the same one Settings → Data downloads.
 * It must be open, because its database host is the only process that may read its data.
 * This checkout's previous database is kept in .shortlisted/db-backups/db.before-restore.
 */
import "./load-env";
import fs from "fs";
import os from "os";
import path from "path";
import { getEnvFilePaths, mergeEnvContent, writeFileAtomic } from "../src/lib/env";
import { appEnv, appEnvName } from "../src/lib/env-compat";
import { getMetaDir } from "../src/lib/meta-dir";
import { getDataDir, getDefaultAppDataDir, isPackagedRuntime } from "../src/lib/paths";
import { restoreLocalDatabase } from "../src/lib/db/local/backup";
import { callHostControl } from "../src/lib/db/local/hostClient";
import type { HostInfo } from "../src/lib/db/local/paths";
import { compareVersions, PGLITE_VERSION } from "../src/lib/db/local/version";
import { acquirePipelineLock, releasePipelineLock } from "../src/lib/system/pipeline-lock";
import { getLocalAppVersion } from "../src/lib/system/releases";

/** Electron's userData folder: named after the package in desktop/package.json. */
const DESKTOP_DATA_FOLDER = "shortlisted-desktop";

function installedDataDirs(): string[] {
  const portable = getDefaultAppDataDir();
  const appData =
    process.platform === "linux"
      ? process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config")
      : path.dirname(portable);
  return [path.join(appData, DESKTOP_DATA_FOLDER), portable];
}

async function findRunningHost(dirs: string[]): Promise<{ dir: string; info: HostInfo } | null> {
  for (const dir of dirs) {
    try {
      const info = JSON.parse(fs.readFileSync(path.join(getMetaDir(dir), "db-host.json"), "utf-8")) as HostInfo;
      const health = await callHostControl(info, "/health", { timeoutMs: 5_000 });
      if (health.ok) return { dir, info };
    } catch {
      // not installed here, or not running
    }
  }
  return null;
}

/** The copy has the installed app's schedule switched on, so make sure this checkout ignores it. */
function turnOffBackgroundRuns(): void {
  if (appEnv("BACKGROUND_RUNS")) return;
  const { webEnvPath } = getEnvFilePaths();
  const content = fs.existsSync(webEnvPath) ? fs.readFileSync(webEnvPath, "utf-8") : "";
  writeFileAtomic(webEnvPath, mergeEnvContent(content, { [appEnvName("BACKGROUND_RUNS")]: "off" }));
  console.log(`Turned off background runs for this checkout (${webEnvPath}).`);
}

async function main(): Promise<void> {
  if (isPackagedRuntime()) throw new Error("This is only for a development checkout.");

  const args = process.argv.slice(2);
  const fromIndex = args.indexOf("--from");
  const from = fromIndex === -1 ? null : args[fromIndex + 1];
  if (fromIndex !== -1 && !from) throw new Error("--from needs a folder.");
  const dirs = from ? [path.resolve(from)] : installedDataDirs();
  if (dirs.some((dir) => path.relative(dir, getDataDir()) === "")) {
    throw new Error("That is this checkout's own data folder.");
  }

  const source = await findRunningHost(dirs);
  if (!source) throw new Error(`Open the installed Shortlisted app first. Looked in:\n  ${dirs.join("\n  ")}`);

  if (compareVersions(source.info.pgliteVersion, PGLITE_VERSION) > 0) {
    throw new Error(
      `The installed app's database (${source.info.pgliteVersion}) is newer than this checkout's (${PGLITE_VERSION}). Update the checkout first.`
    );
  }
  const { version } = getLocalAppVersion();
  if (compareVersions(source.info.appVersion, version) > 0) {
    console.warn(`The installed app (${source.info.appVersion}) is newer than this checkout (${version}); some data may not fit.`);
  }

  if (!acquirePipelineLock()) throw new Error("A search is running in this checkout. Try again when it is done.");
  try {
    console.log(`Copying from ${source.dir} ...`);
    const res = await callHostControl(source.info, "/export", { method: "POST", timeoutMs: 5 * 60_000 });
    if (!res.ok) throw new Error(`The installed app could not make a copy (HTTP ${res.status}).`);
    const backup = await res.blob();

    turnOffBackgroundRuns();
    await restoreLocalDatabase(backup.stream());
    console.log(`Done (${(backup.size / 1024 / 1024).toFixed(1)} MB). Restart the dev server if it is open.`);
  } finally {
    releasePipelineLock();
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`[ERROR] ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
);
