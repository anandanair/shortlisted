import { describe, expect, it } from "vitest";
import {
  compareSemver,
  getDesktopUpdateAssetNames,
  releaseHasUpdateFiles,
} from "./releases";

const asset = (name: string) => ({ name, downloadUrl: `https://example.com/${name}`, size: 1 });

describe("releases helpers", () => {
  it("compares semantic versions accurately", () => {
    expect(compareSemver("v2.4.0", "2.3.1")).toBe(1);
    expect(compareSemver("2.3.1", "v2.3.1")).toBe(0);
    expect(compareSemver("2.3.0", "2.3.1")).toBe(-1);
  });

  it("names the desktop updater files per OS/arch", () => {
    expect(getDesktopUpdateAssetNames("v3.6.0", "win32", "x64")).toEqual([
      "latest.yml",
      "Shortlisted-Setup-3.6.0.exe",
    ]);
    expect(getDesktopUpdateAssetNames("3.6.0", "darwin", "arm64")).toEqual([
      "latest-mac.yml",
      "Shortlisted-3.6.0-arm64.zip",
    ]);
    expect(getDesktopUpdateAssetNames("3.6.0", "linux", "x64")).toEqual([]);
  });

  it("offers a desktop update only once its updater files are on the release", () => {
    const uploading = { version: "3.6.0", assets: [asset("Shortlisted-Setup-3.6.0.exe")] };
    expect(releaseHasUpdateFiles(uploading, "electron", "win32", "x64")).toBe(false);

    const windowsReady = {
      version: "3.6.0",
      assets: [asset("Shortlisted-Setup-3.6.0.exe"), asset("latest.yml")],
    };
    expect(releaseHasUpdateFiles(windowsReady, "electron", "win32", "x64")).toBe(true);
    // The Mac files are built separately and may still be missing.
    expect(releaseHasUpdateFiles(windowsReady, "electron", "darwin", "arm64")).toBe(false);
  });

  it("never holds back git and ZIP installs, which update from the source archive", () => {
    const empty = { version: "3.6.0", assets: [] };
    expect(releaseHasUpdateFiles(empty, "git", "win32", "x64")).toBe(true);
    expect(releaseHasUpdateFiles(empty, "archive", "darwin", "arm64")).toBe(true);
  });
});
