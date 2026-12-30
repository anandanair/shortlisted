import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { backUpDatabase, latestBackup, restoreDatabase } from "../../../../scripts/lib/db-backups.mjs";
import { readTestBuild } from "./releases";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-build-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("readTestBuild", () => {
  const write = (text: string) => fs.writeFileSync(path.join(dir, "test-build.json"), text);

  it("reads what the test build was made from", () => {
    const testBuild = { commit: "abc1234", branch: "main", changes: 0, builtAt: "2026-12-30T10:00:00.000Z" };
    write(JSON.stringify(testBuild));
    expect(readTestBuild(dir)).toEqual(testBuild);
  });

  it("is null for a release and for a broken file", () => {
    expect(readTestBuild(dir)).toBeNull();
    write("{ not json");
    expect(readTestBuild(dir)).toBeNull();
    write("{}");
    expect(readTestBuild(dir)).toBeNull();
  });
});

describe("database backups around a test build", () => {
  const at = (day: number) => new Date(Date.UTC(2026, 0, day, 9, 30, 15, 42));
  const setDb = (content: string, stamp = "0.3") => {
    fs.mkdirSync(path.join(dir, "db", "base"), { recursive: true });
    fs.writeFileSync(path.join(dir, "db", "base", "1"), content);
    fs.writeFileSync(path.join(dir, "db-pglite-version"), stamp);
  };
  const readDb = (root = dir) => fs.readFileSync(path.join(root, "db", "base", "1"), "utf-8");
  const names = () => fs.readdirSync(path.join(dir, "db-backups")).sort();

  it("puts a backup back and keeps the database it replaced", () => {
    setDb("before", "0.3");
    const backup = backUpDatabase(dir, at(1));
    setDb("after", "0.4");

    expect(latestBackup(dir)).toEqual({ dir: backup, madeAt: at(1) });
    const aside = restoreDatabase(dir, latestBackup(dir)!.dir, at(2));

    expect(readDb()).toBe("before");
    expect(fs.readFileSync(path.join(dir, "db-pglite-version"), "utf-8")).toBe("0.3");
    expect(readDb(aside!)).toBe("after");
    expect(fs.readFileSync(path.join(aside!, "db-pglite-version"), "utf-8")).toBe("0.4");
    expect(readDb(backup!)).toBe("before");
  });

  it("keeps the last 3 and leaves other backups alone", () => {
    setDb("x");
    fs.mkdirSync(path.join(dir, "db-backups", "db.before-restore", "db"), { recursive: true });
    for (let day = 1; day <= 5; day++) backUpDatabase(dir, at(day));
    expect(names()).toEqual([
      "db.before-restore",
      "test-build-2026-01-03T09-30-15-042Z",
      "test-build-2026-01-04T09-30-15-042Z",
      "test-build-2026-01-05T09-30-15-042Z",
    ]);
  });

  it("has nothing to back up without a local database", () => {
    expect(backUpDatabase(dir, at(1))).toBeNull();
    expect(latestBackup(dir)).toBeNull();
  });
});
