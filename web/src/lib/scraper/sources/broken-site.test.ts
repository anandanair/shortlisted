import { expect, it } from "vitest";
import { brokenSiteIssueUrl, brokenSiteText, isBrokenKind } from "./broken-site";

it("says it in plain words", () => {
  expect(brokenSiteText("Arbeitnow", true)).toBe("Arbeitnow isn't working right now. We try again every day.");
  expect(brokenSiteText("Arbeitnow", false)).toBe("Arbeitnow wasn't working on this day.");
});

it("the issue holds the site, the problem, the date and the version, and nothing else", () => {
  const url = new URL(brokenSiteIssueUrl({ label: "Arbeitnow", kind: "not_found", day: "2026-12-31", version: "4.1.1" }));
  expect(url.origin + url.pathname).toBe("https://github.com/anandanair/shortlisted/issues/new");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    title: "Job site not working: Arbeitnow",
    body: "Job site: Arbeitnow\nProblem: The address of its list is gone (not_found)\nDate: 2026-12-31\nShortlisted: 4.1.1",
  });
});

it("knows its own kinds of problems", () => {
  expect(isBrokenKind("no_jobs")).toBe(true);
  for (const kind of ["other", "toString", null, 1]) expect(isBrokenKind(kind)).toBe(false);
});
