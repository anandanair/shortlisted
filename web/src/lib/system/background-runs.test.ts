import { describe, expect, it } from "vitest";
import { backgroundRunsOff } from "./background-runs";

describe("backgroundRunsOff", () => {
  it.each(["off", "OFF", " off ", "0", "false", "no"])("is off for %j", (value) => {
    expect(backgroundRunsOff({ SHORTLISTED_BACKGROUND_RUNS: value })).toBe(true);
  });

  it.each([undefined, "", "on", "1", "true"])("keeps background runs for %j", (value) => {
    expect(backgroundRunsOff({ SHORTLISTED_BACKGROUND_RUNS: value })).toBe(false);
  });
});
