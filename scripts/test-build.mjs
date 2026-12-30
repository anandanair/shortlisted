#!/usr/bin/env node
/**
 * Installs what is checked out over the installed Windows app, without a release.
 *
 *   npm run test-build                            build, back up the data, install
 *   npm run test-build:undo                       put the latest official release back, keep the data
 *   npm run test-build:undo -- --restore-data     ... and put back the backup of the last test build
 *
 *   --yes     don't ask before installing
 *   --trial   use "Shortlisted Trial" instead, a separate app with its own data, to test this script
 *   --installer <file>   (undo) install this file instead of downloading the latest release
 *
 * The version number stays the same, so the next release is offered as a normal update.
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { backUpDatabase, latestBackup, restoreDatabase } from "./lib/db-backups.mjs";
import { runOrThrow } from "./lib/stage-standalone.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktopDir = path.join(repoRoot, "desktop");
const cacheDir = path.join(repoRoot, ".cache");
const MIGRATIONS = "web/src/lib/setup/migrations.ts";
const REPO = "anandanair/shortlisted";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueOf = (flag) => (has(flag) ? args[args.indexOf(flag) + 1] : undefined);

/** guid is the installer's registry key, which electron-builder derives from appId. */
const REAL = { name: "Shortlisted", dataFolder: "shortlisted-desktop", guid: "d58e4dfe-2347-5938-89d4-ef5ee3ae6e8e" };
const TRIAL = {
  name: "Shortlisted Trial",
  dataFolder: "shortlisted-trial",
  guid: "0b6f3a52-7c1d-4e0e-9a55-3f1f6f0f7a11",
  appId: "com.shortlisted.trial",
};
const target = has("--trial") ? TRIAL : REAL;

const CLOSE_TIMEOUT_MS = 2 * 60_000;
const SEARCH_TIMEOUT_MS = 30 * 60_000;
const START_TIMEOUT_MS = 2 * 60_000;

/** A problem with a message written for the person running this. */
class Stop extends Error {}

const say = (text) => console.log(`[test-build] ${text}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function capture(cmd, cmdArgs) {
  const res = spawnSync(cmd, cmdArgs, { cwd: repoRoot, encoding: "utf-8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  return res.status === 0 ? res.stdout.trim() : null;
}
const git = (...gitArgs) => capture("git", gitArgs);

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

// --- The installed app ---------------------------------------------------------------------

function registryValue(key, name) {
  const out = capture("reg", ["query", key, "/v", name]);
  return out?.match(/REG_SZ\s+(.*)$/m)?.[1].trim() ?? null;
}

function installedApp() {
  const dir = registryValue(`HKCU\\Software\\${target.guid}`, "InstallLocation");
  const exe = dir && path.join(dir, `${target.name}.exe`);
  if (!exe || !fs.existsSync(exe)) return null;
  const version = registryValue(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${target.guid}`, "DisplayVersion");
  return { exe, version };
}

const metaDir = path.join(process.env.APPDATA ?? "", target.dataFolder, ".shortlisted");

/** Every process of the app: windows, server, database host and searches all run from its exe. */
function runningPids(exe) {
  const name = path.basename(exe).replace(/'/g, "''");
  const out = capture("powershell", [
    "-NoProfile",
    "-Command",
    `$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Filter "Name='${name}'" | ForEach-Object { "$($_.ProcessId)|$($_.ExecutablePath)" }`,
  ]);
  if (out === null) throw new Stop("Couldn't check whether the app is running.");
  return out
    .split(/\r?\n/)
    .map((line) => line.split("|"))
    .filter(([, file]) => file?.toLowerCase() === exe.toLowerCase())
    .map(([pid]) => Number(pid));
}

/** Without ELECTRON_RUN_AS_NODE, which would make the exe run as plain Node. */
function appEnv() {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

function launch(exe, exeArgs = []) {
  spawn(exe, exeArgs, { detached: true, stdio: "ignore", env: appEnv() }).unref();
}

function searchRunning() {
  try {
    const { pid, startedAt } = JSON.parse(fs.readFileSync(path.join(metaDir, "pipeline.lock"), "utf-8"));
    return isPidAlive(pid) && Date.now() - new Date(startedAt).getTime() < 2 * 60 * 60_000;
  } catch {
    return false;
  }
}

/** Closes the app the way its tray menu does, which also closes the database. Never kills it. */
async function closeApp(exe) {
  if (runningPids(exe).length === 0) return;

  if (searchRunning()) {
    say("A search is running. Waiting until it is done...");
    const deadline = Date.now() + SEARCH_TIMEOUT_MS;
    while (searchRunning()) {
      if (Date.now() > deadline) throw new Stop("The search is still running after 30 minutes. Nothing was changed.");
      await sleep(3_000);
    }
  }

  say(`Closing ${target.name}...`);
  if (runningPids(exe).length > 0) launch(exe, ["--quit"]);
  const started = Date.now();
  let hinted = false;
  while (runningPids(exe).length > 0) {
    if (Date.now() - started > CLOSE_TIMEOUT_MS) {
      throw new Stop(`${target.name} is still running after 2 minutes. Nothing was installed. Quit it from its tray icon (or end it in Task Manager) and try again.`);
    }
    if (!hinted && Date.now() - started > 15_000) {
      hinted = true;
      say(`Still open. Please quit it yourself: right-click the ${target.name} tray icon, then Quit. I'll go on by myself.`);
    }
    await sleep(1_000);
  }
}

function runInstaller(file) {
  say("Installing...");
  // The options the app's own updater uses, so the folder and shortcuts stay as they are.
  const res = spawnSync(file, ["--updated", "/S", "/currentuser", "--force-run"], { env: appEnv(), windowsHide: true });
  if (res.error || res.status !== 0) throw new Stop(`The installer failed (${res.error?.message ?? `exit ${res.status}`}).`);
}

/** Waits until the installed app itself answers, not a dev server that also runs here. */
async function waitForApp(isRight) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const app = installedApp();
    const pids = app ? runningPids(app.exe) : [];
    if (pids.length > 0) {
      const answers = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          fetch(`http://127.0.0.1:${3000 + i}/api/system/health`, { signal: AbortSignal.timeout(2_000) })
            .then((res) => res.json())
            .catch(() => null)
        )
      );
      const health = answers.find((a) => a && pids.includes(a.pid));
      if (health) {
        if (isRight(health)) return health;
        throw new Stop(`The app started, but it is not the version that was installed (v${health.version}).`);
      }
    }
    await sleep(2_000);
  }
  throw new Stop(`${target.name} didn't start within 2 minutes. Its log: ${path.join(metaDir, "server.log")}`);
}

/** Closes the app, runs the steps, and opens the app again if one of them fails. */
async function withAppClosed(app, steps) {
  try {
    if (app) await closeApp(app.exe);
    await steps();
  } catch (err) {
    if (app && fs.existsSync(app.exe) && runningPids(app.exe).length === 0) {
      say("Opening the app again.");
      launch(app.exe);
    }
    throw err;
  }
}

async function confirm(question) {
  if (has("--yes")) return;
  if (!process.stdin.isTTY) throw new Stop("Run this in a terminal, or add --yes to install without a question.");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} (y/N) `);
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) throw new Stop("Stopped. Your app was not changed.");
}

// --- Building ------------------------------------------------------------------------------

const migrationIds = (source) => new Set([...(source ?? "").matchAll(/^\s*id: "(\d{8}_[^"]+)"/gm)].map((m) => m[1]));
const missingFrom = (ids, base) => [...ids].filter((id) => !base.has(id));

/** Says what is about to be built, and returns what the app will show about it. */
function describeCheckout(version) {
  git("fetch", "--quiet", "--tags", "origin");
  const commit = git("rev-parse", "--short=7", "HEAD");
  const branch = git("branch", "--show-current") || "no branch";
  const changes = (git("status", "--porcelain") ?? "").split("\n").filter(Boolean).length;
  const after = git("rev-list", "--count", `v${version}..HEAD`);
  const ids = migrationIds(fs.readFileSync(path.join(repoRoot, MIGRATIONS), "utf-8"));
  const released = git("show", `v${version}:${MIGRATIONS}`);
  const merged = git("show", `origin/main:${MIGRATIONS}`);

  const parts = [`${branch} ${commit}`];
  if (after !== null) parts.push(`${after} commits after v${version}`);
  if (changes) parts.push(`${changes} files not committed`);
  if (released) parts.push(`${missingFrom(ids, migrationIds(released)).length} database changes`);
  say(`Building ${parts.join(", ")}.`);

  const unmerged = merged ? missingFrom(ids, migrationIds(merged)) : [];
  if (unmerged.length > 0) {
    say(`WARNING: these database changes are not in main yet: ${unmerged.join(", ")}`);
    say("Your app applies each one once. If it changes before it is merged, your database keeps the old form.");
  }
  return { commit, branch, changes, builtAt: new Date().toISOString() };
}

/** True when an installed package is missing or has another version than the lock file. */
function packagesOutdated(dir) {
  const read = (...file) => JSON.parse(fs.readFileSync(path.join(dir, ...file), "utf-8"));
  // The packages themselves, not node_modules/.package-lock.json, which can be wrong.
  const installedVersion = (name) => {
    try {
      return read(name, "package.json").version;
    } catch {
      return null;
    }
  };
  return Object.entries(read("package-lock.json").packages).some(
    ([name, pkg]) => name && !pkg.optional && !pkg.devOptional && !pkg.peer && installedVersion(name) !== pkg.version
  );
}

async function download(url, file) {
  const res = await fetch(url, { headers: { "User-Agent": "shortlisted-test-build" } });
  if (!res.ok) throw new Stop(`Couldn't download ${url} (HTTP ${res.status}).`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

const hashOf = (file, algorithm, encoding) => crypto.createHash(algorithm).update(fs.readFileSync(file)).digest(encoding);

/**
 * electron-builder sets the exe's icon with a tool from an archive that also holds Mac symlinks,
 * and Windows only lets administrators unpack those. Unpack it here without the Mac folder, in a
 * cache of our own that electron-builder then uses.
 */
async function prepareBuilderCache() {
  const cache = path.join(cacheDir, "electron-builder");
  const name = "winCodeSign-2.6.0";
  const dir = path.join(cache, "winCodeSign", name);
  if (!fs.existsSync(dir)) {
    say("Getting the tool that sets the app icon (once)...");
    const archive = path.join(cache, `${name}.7z`);
    await download(`https://github.com/electron-userland/electron-builder-binaries/releases/download/${name}/${name}.7z`, archive);
    if (hashOf(archive, "sha256", "hex") !== "cdaec7154dda7cc31f88d886e2489379a0625a737d610b5ae7f62a12f16743a4") {
      throw new Stop(`${name}.7z isn't the expected file.`);
    }
    fs.rmSync(`${dir}.partial`, { recursive: true, force: true });
    runOrThrow(path.join(desktopDir, "node_modules", "7zip-bin", "win", "x64", "7za.exe"), ["x", "-bd", "-bso0", "-xr!darwin", archive, `-o${dir}.partial`], repoRoot);
    fs.renameSync(`${dir}.partial`, dir);
    fs.rmSync(archive);
  }
  return cache;
}

async function buildInstaller(version, testBuild) {
  if (packagesOutdated(desktopDir)) runOrThrow("npm", ["ci", "--no-audit", "--no-fund"], desktopDir);
  const cache = await prepareBuilderCache();

  runOrThrow("node", ["scripts/build-desktop-resources.mjs"], repoRoot);
  fs.writeFileSync(path.join(desktopDir, "resources", "app", "test-build.json"), JSON.stringify(testBuild, null, 2));
  runOrThrow("node", ["scripts/build-desktop-main.mjs"], repoRoot, target.appId ? { SHORTLISTED_DESKTOP_APP_ID: target.appId } : {});

  const outDir = path.join(desktopDir, "dist");
  fs.rmSync(outDir, { recursive: true, force: true });
  const trialOptions =
    target === TRIAL
      ? [`-c.appId=${TRIAL.appId}`, `-c.productName=${TRIAL.name}`, `-c.nsis.shortcutName=${TRIAL.name}`, `-c.nsis.guid=${TRIAL.guid}`, `-c.extraMetadata.name=${TRIAL.dataFolder}`]
      : [];
  runOrThrow(
    "node",
    [path.join(desktopDir, "node_modules", "electron-builder", "cli.js"), "--win", "--x64", "--publish", "never", "-c.compression=store", ...trialOptions],
    desktopDir,
    // Level 1 and "store" pack in less than half the time and only make the installer larger.
    { ELECTRON_BUILDER_CACHE: cache, ELECTRON_BUILDER_COMPRESSION_LEVEL: "1", CSC_IDENTITY_AUTO_DISCOVERY: "false" }
  );
  return path.join(outDir, `Shortlisted-Setup-${version}.exe`);
}

// --- Commands ------------------------------------------------------------------------------

async function install() {
  const { version } = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf-8"));
  const app = installedApp();
  if (!app && target === REAL) throw new Stop("Shortlisted isn't installed on this computer.");
  if (app?.version && compareVersions(version, app.version) < 0) {
    throw new Stop(`This checkout (v${version}) is older than your app (v${app.version}). Pull main first.`);
  }
  if (packagesOutdated(path.join(repoRoot, "web"))) throw new Stop("Packages are out of date. Run npm run install:web first.");

  const testBuild = describeCheckout(version);
  const installer = await buildInstaller(version, testBuild);
  await confirm(`Install over your ${target.name} app now?`);

  await withAppClosed(app, async () => {
    const backup = backUpDatabase(metaDir);
    say(backup ? `Backed up your data to ${backup}` : "No local database to back up.");
    runInstaller(installer);
  });
  await waitForApp((health) => health.testBuild?.builtAt === testBuild.builtAt);
  say(`Done. ${target.name} now runs v${version}, test build ${testBuild.commit}. To go back: npm run test-build:undo`);
}

async function officialInstaller() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { "User-Agent": "shortlisted-test-build" } });
  if (!res.ok) throw new Stop(`Couldn't look up the latest release (HTTP ${res.status}).`);
  const version = (await res.json()).tag_name.replace(/^v/, "");
  const name = `Shortlisted-Setup-${version}.exe`;
  const base = `https://github.com/${REPO}/releases/download/v${version}`;
  const file = path.join(cacheDir, "releases", name);
  const info = `${file}.yml`;
  await download(`${base}/latest.yml`, info);
  const sha512 = fs.readFileSync(info, "utf-8").match(/^sha512: (\S+)/m)?.[1];
  if (!fs.existsSync(file) || hashOf(file, "sha512", "base64") !== sha512) {
    say(`Downloading v${version}...`);
    await download(`${base}/${name}`, file);
    if (hashOf(file, "sha512", "base64") !== sha512) {
      fs.rmSync(file);
      throw new Stop("The downloaded installer is damaged. Try again.");
    }
  }
  return { version, file };
}

async function undo() {
  const app = installedApp();
  if (!app) throw new Stop(`${target.name} isn't installed on this computer.`);
  const custom = valueOf("--installer");
  if (target === TRIAL && !custom) throw new Stop("The trial app has no official release. Add --installer <file>.");

  const backup = has("--restore-data") ? latestBackup(metaDir) : null;
  if (has("--restore-data")) {
    if (!backup) throw new Stop("There is no backup from a test build.");
    say(`Your data goes back to ${backup.madeAt.toLocaleString()}. Anything you did in the app after that is lost.`);
  }
  const official = custom ? { version: null, file: path.resolve(custom) } : await officialInstaller();
  if (!fs.existsSync(official.file)) throw new Stop(`${official.file} doesn't exist.`);
  if (official.version && app.version && compareVersions(official.version, app.version) < 0) {
    throw new Stop(`The latest release (v${official.version}) is older than your app (v${app.version}).`);
  }
  await confirm(`Put ${official.version ? `v${official.version}` : path.basename(official.file)} back now?`);

  await withAppClosed(app, async () => {
    if (backup) {
      const aside = restoreDatabase(metaDir, backup.dir);
      say(`Put your data back.${aside ? ` The replaced data is in ${aside}` : ""}`);
    }
    runInstaller(official.file);
  });
  const health = await waitForApp((h) => !official.version || (h.version === official.version && !h.testBuild));
  say(`Done. ${target.name} runs v${health.version}${health.testBuild ? `, test build ${health.testBuild.commit}` : ""} again.`);
}

async function main() {
  if (process.platform !== "win32") throw new Stop("This only works on Windows.");
  if (!process.env.APPDATA) throw new Stop("Couldn't find the app data folder.");
  await (has("--undo") ? undo() : install());
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`[test-build] ${err instanceof Stop ? err.message : (err?.stack ?? err)}`);
    process.exit(1);
  }
);
