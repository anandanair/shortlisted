import { describe, expect, it } from "vitest";
import { postedAge, postedOn } from "./job-format";

const now = Date.parse("2026-12-27T12:00:00Z");
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

describe("postedAge", () => {
  it.each([
    [14, "Posted 2 weeks ago", false],
    [30, "Posted 4 weeks ago", false],
    [31, "Posted 4 weeks ago", true],
    [59, "Posted 8 weeks ago", true],
    [60, "Posted 2 months ago", true],
    [400, "Posted over a year ago", true],
  ])("%i days", (days, text, old) => expect(postedAge(daysAgo(days), now)).toEqual({ text, old }));

  it("says nothing about new jobs, future dates and unknown dates", () => {
    for (const date of [daysAgo(13), daysAgo(-3), null, undefined, "", "soon"]) expect(postedAge(date, now)).toBeNull();
  });
});

it("postedOn gives the site's own day, with the year only when it's another one", () => {
  expect(postedOn("2026-12-03T00:00:00Z", new Date(now))).toBe("posted Dec 3");
  expect(postedOn("2025-12-03T00:00:00Z", new Date(now))).toBe("posted Dec 3, 2025");
  expect(postedOn(null)).toBeNull();
});
