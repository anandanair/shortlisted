import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveWorkerCommand } from "./worker-command";

let webDir: string;

function write(rel: string): void {
  const file = path.join(webDir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "");
}

beforeEach(() => {
  webDir = fs.mkdtempSync(path.join(os.tmpdir(), "worker-command-"));
  vi.stubEnv("SHORTLISTED_PACKAGED", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(webDir, { recursive: true, force: true });
});

describe("resolveWorkerCommand", () => {
  it("runs a script in one Node process, without tsx's CLI (it opens a terminal window on Windows)", () => {
    write("scripts/db-host.ts");
    write("node_modules/tsx/dist/cli.mjs");
    const cmd = resolveWorkerCommand("db-host", webDir);
    expect(cmd?.command).toBe(process.execPath);
    expect(cmd?.args).toEqual(["--import", "tsx", path.join(webDir, "scripts", "db-host.ts")]);
    expect(cmd?.cwd).toBe(webDir);
  });

  it("returns null when there is nothing to run", () => {
    expect(resolveWorkerCommand("db-host", webDir)).toBeNull();
  });
});
