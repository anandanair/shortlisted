import fs from "fs";
import path from "path";

/**
 * The steps of a restore that touch the data folders (used by scripts/db-host.ts). The
 * current database is only replaced by a backup that is ready to use, and it comes back
 * when the swap fails. Opening a database is passed in, which keeps this testable.
 */

export interface ClosableDb {
  close(): Promise<void>;
}

/**
 * Unpacks a backup into `stagingDir` and brings it to the current schema there, so a backup
 * that can't be used never touches the current data. Leaves no folder behind when it fails.
 */
export async function prepareBackup<T extends ClosableDb>(
  stagingDir: string,
  steps: {
    /** Opens the backup in `stagingDir`. */
    load: () => Promise<T>;
    /** Throws when it isn't a Shortlisted database. */
    check: (db: T) => Promise<unknown>;
    /** Applies pending migrations. */
    upgrade: (db: T) => Promise<unknown>;
  }
): Promise<void> {
  fs.rmSync(stagingDir, { recursive: true, force: true });
  let problem = "That file is not a Shortlisted backup";
  try {
    const staged = await steps.load();
    try {
      await steps.check(staged);
      problem = "This backup couldn't be updated for this version of Shortlisted. Your data wasn't changed";
      await steps.upgrade(staged);
    } finally {
      await staged.close();
    }
  } catch (err) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw new Error(`${problem} (${(err as Error).message}).`);
  }
}

export interface SwapResult<T> {
  /** The open database: the restored one, or the earlier one when `error` is set. */
  db: T;
  error: Error | null;
}

/**
 * Puts the prepared database in `dbDir` and opens it. The earlier one (already closed) is
 * kept in `keepDir`. When a step fails, the earlier database is put back and opened instead.
 */
export async function swapInBackup<T>(
  dirs: { dbDir: string; stagingDir: string; keepDir: string },
  open: () => Promise<T>
): Promise<SwapResult<T>> {
  const { dbDir, stagingDir, keepDir } = dirs;
  let movedAside = false;
  try {
    fs.mkdirSync(path.dirname(keepDir), { recursive: true });
    fs.rmSync(keepDir, { recursive: true, force: true });
    fs.renameSync(dbDir, keepDir);
    movedAside = true;
    fs.renameSync(stagingDir, dbDir);
    return { db: await open(), error: null };
  } catch (err) {
    if (movedAside) {
      fs.rmSync(dbDir, { recursive: true, force: true });
      fs.renameSync(keepDir, dbDir);
    }
    fs.rmSync(stagingDir, { recursive: true, force: true });
    const db = await open();
    return {
      db,
      error: new Error(`The backup couldn't be put in place. Your data wasn't changed (${(err as Error).message}).`),
    };
  }
}
