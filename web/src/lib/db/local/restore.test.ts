import fs from "fs";
import os from "os";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getFullInitSql } from "@/lib/setup/schema";
import { bootstrapLocalDatabase } from "./bootstrap";
import { prepareBackup, swapInBackup } from "./restore";

let root: string;
let dbDir: string;
let stagingDir: string;
let keepDir: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-restore-"));
  dbDir = path.join(root, "db");
  stagingDir = path.join(root, "db-restore-staging");
  keepDir = path.join(root, "db-backups", "db.before-restore");
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function writeFolder(dir: string, content: string) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "data"), content);
}

const contentOf = (dir: string) => fs.readFileSync(path.join(dir, "data"), "utf-8");

describe("prepareBackup", () => {
  const prepare = (backup: Blob) =>
    prepareBackup(stagingDir, {
      load: () => PGlite.create(stagingDir, { loadDataDir: backup }),
      check: (db) => db.query("SELECT count(*) FROM public.schema_migrations"),
      upgrade: (db) => bootstrapLocalDatabase(db, getFullInitSql()),
    });

  async function backupOf(sql: string): Promise<Blob> {
    const db = await PGlite.create();
    try {
      await db.exec(sql);
      return await db.dumpDataDir("gzip");
    } finally {
      await db.close();
    }
  }

  it("refuses a backup whose tables can't be updated, and leaves nothing behind", async () => {
    const backup = await backupOf("CREATE TABLE public.schema_migrations (version text PRIMARY KEY)");
    await expect(prepare(backup)).rejects.toThrow(/couldn't be updated.*Your data wasn't changed/);
    expect(fs.existsSync(stagingDir)).toBe(false);
  }, 60_000);

  it("refuses a database that isn't Shortlisted's", async () => {
    const backup = await backupOf("CREATE TABLE public.other (id int)");
    await expect(prepare(backup)).rejects.toThrow(/not a Shortlisted backup/);
    expect(fs.existsSync(stagingDir)).toBe(false);
  }, 60_000);

  it("closes a good backup and leaves it ready to swap in", async () => {
    let closed = false;
    const steps: string[] = [];
    await prepareBackup(stagingDir, {
      load: async () => {
        writeFolder(stagingDir, "backup");
        return { close: async () => void (closed = true) };
      },
      check: async () => steps.push("check"),
      upgrade: async () => steps.push("upgrade"),
    });
    expect(steps).toEqual(["check", "upgrade"]);
    expect(closed).toBe(true);
    expect(contentOf(stagingDir)).toBe("backup");
  });
});

describe("swapInBackup", () => {
  const open = async () => contentOf(dbDir);

  it("opens the backup and keeps the earlier data", async () => {
    writeFolder(dbDir, "current");
    writeFolder(stagingDir, "backup");
    writeFolder(keepDir, "from the restore before");

    const result = await swapInBackup({ dbDir, stagingDir, keepDir }, open);

    expect(result).toEqual({ db: "backup", error: null });
    expect(contentOf(keepDir)).toBe("current");
    expect(fs.existsSync(stagingDir)).toBe(false);
  });

  it("puts the earlier data back when the backup doesn't open", async () => {
    writeFolder(dbDir, "current");
    writeFolder(stagingDir, "backup");

    const result = await swapInBackup({ dbDir, stagingDir, keepDir }, async () => {
      const content = await open();
      if (content === "backup") throw new Error("broken");
      return content;
    });

    expect(result.db).toBe("current");
    expect(result.error?.message).toMatch(/Your data wasn't changed \(broken\)/);
    expect(contentOf(dbDir)).toBe("current");
    expect(fs.existsSync(stagingDir)).toBe(false);
  });

  it("puts the earlier data back when the backup can't be moved into place", async () => {
    writeFolder(dbDir, "current");

    const result = await swapInBackup({ dbDir, stagingDir, keepDir }, open);

    expect(result.db).toBe("current");
    expect(result.error).toBeInstanceOf(Error);
    expect(contentOf(dbDir)).toBe("current");
  });
});
