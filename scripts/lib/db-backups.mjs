/**
 * Copies of the installed app's local database, made around a test build (scripts/test-build.mjs).
 * The app must be closed: a copy of an open database can't be used.
 */
import fs from "node:fs";
import path from "node:path";

const KEEP = 3;
const DB = "db";
/** Names the PGlite version that wrote the database, so it belongs to the copy. */
const STAMP = "db-pglite-version";

const backupsDir = (metaDir) => path.join(metaDir, "db-backups");

function folderStats(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    files++;
    bytes += fs.statSync(path.join(entry.parentPath, entry.name)).size;
  }
  return { files, bytes };
}

function copyChecked(from, to) {
  fs.cpSync(from, to, { recursive: true, preserveTimestamps: true });
  const a = folderStats(from);
  const b = folderStats(to);
  if (a.files !== b.files || a.bytes !== b.bytes) throw new Error(`The copy of ${from} is incomplete.`);
}

function list(metaDir, prefix) {
  const dir = backupsDir(metaDir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && fs.existsSync(path.join(dir, name, DB)))
    .sort()
    .map((name) => path.join(dir, name));
}

function prune(metaDir, prefix) {
  for (const old of list(metaDir, prefix).slice(0, -KEEP)) fs.rmSync(old, { recursive: true, force: true });
}

const stampOf = (now) => now.toISOString().replace(/[:.]/g, "-");

/** Copies the database and returns the copy's folder, or null when there is no local database. */
export function backUpDatabase(metaDir, now = new Date()) {
  if (!fs.existsSync(path.join(metaDir, DB))) return null;
  const target = path.join(backupsDir(metaDir), `test-build-${stampOf(now)}`);
  const partial = path.join(backupsDir(metaDir), `partial-${stampOf(now)}`);
  try {
    fs.mkdirSync(partial, { recursive: true });
    copyChecked(path.join(metaDir, DB), path.join(partial, DB));
    if (fs.existsSync(path.join(metaDir, STAMP))) fs.copyFileSync(path.join(metaDir, STAMP), path.join(partial, STAMP));
    fs.renameSync(partial, target);
  } catch (err) {
    fs.rmSync(partial, { recursive: true, force: true });
    throw err;
  }
  prune(metaDir, "test-build-");
  return target;
}

/** The newest backup and when it was made, or null. */
export function latestBackup(metaDir) {
  const dir = list(metaDir, "test-build-").at(-1);
  if (!dir) return null;
  const [date, time] = path.basename(dir).slice("test-build-".length).split("T");
  const [h, m, s, ms] = time.replace("Z", "").split("-");
  return { dir, madeAt: new Date(`${date}T${h}:${m}:${s}.${ms}Z`) };
}

/** Puts a backup back. The database it replaces is kept; returns that folder (null when there was none). */
export function restoreDatabase(metaDir, backupDir, now = new Date()) {
  const incoming = path.join(metaDir, "db.incoming");
  fs.rmSync(incoming, { recursive: true, force: true });
  copyChecked(path.join(backupDir, DB), incoming);

  let aside = null;
  if (fs.existsSync(path.join(metaDir, DB))) {
    aside = path.join(backupsDir(metaDir), `replaced-${stampOf(now)}`);
    fs.mkdirSync(aside, { recursive: true });
    fs.renameSync(path.join(metaDir, DB), path.join(aside, DB));
    if (fs.existsSync(path.join(metaDir, STAMP))) fs.renameSync(path.join(metaDir, STAMP), path.join(aside, STAMP));
  }
  fs.renameSync(incoming, path.join(metaDir, DB));
  if (fs.existsSync(path.join(backupDir, STAMP))) fs.copyFileSync(path.join(backupDir, STAMP), path.join(metaDir, STAMP));
  prune(metaDir, "replaced-");
  return aside;
}
