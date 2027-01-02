import { describe, expect, it } from "vitest";
import {
  isThisComputer,
  parseBounds,
  parseSites,
  plainUserAgent,
  siteOf,
  sitesToRemember,
  webUrl,
} from "../../../../desktop/src/jobSiteRules";

// The desktop app's rules for job sites inside its window. They are tested here because the
// checks run only for web/.

describe("webUrl", () => {
  it("takes web addresses and nothing else", () => {
    expect(webUrl("https://jobs.example.com/1")?.hostname).toBe("jobs.example.com");
    expect(webUrl("http://jobs.example.com")?.protocol).toBe("http:");
    for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "example.com", "", null, 5]) {
      expect(webUrl(bad)).toBeNull();
    }
  });
});

describe("isThisComputer", () => {
  it.each([
    "http://127.0.0.1:3000/api/jobs",
    "http://127.1:3000",
    "http://2130706433/",
    "http://0.0.0.0:3000",
    "http://localhost:3000",
    "http://LOCALHOST.:3000",
    "http://app.localhost",
    "ws://localhost:3000",
    "http://[::1]:3000",
    "http://[::]:3000",
    "http://[::ffff:127.0.0.1]:3000",
    "http://[::ffff:0.0.0.0]:3000",
  ])("blocks %s", (url) => expect(isThisComputer(url)).toBe(true));

  it.each([
    "https://jobs.example.com",
    "https://localhost.example.com",
    "https://notlocalhost",
    "https://127.example.com",
    "http://[2001:db8::1]/",
    "about:blank",
    "blob:https://jobs.example.com/1",
  ])("leaves %s alone", (url) => expect(isThisComputer(url)).toBe(false));
});

describe("siteOf", () => {
  it.each([
    ["https://www.linkedin.com/jobs/view/1", "linkedin.com"],
    ["https://sg.linkedin.com/jobs/view/1", "linkedin.com"],
    ["https://acme.wd3.myworkdayjobs.com/en-US/careers", "myworkdayjobs.com"],
    ["https://careers.acme.com.sg/apply", "acme.com.sg"],
    ["https://jobs.acme.co.uk/1", "acme.co.uk"],
    ["https://jobs.lever.co/acme/1", "lever.co"],
    ["https://acme.io", "acme.io"],
    ["http://192.168.1.5:8080/", "192.168.1.5"],
    ["http://intranet/", "intranet"],
  ])("%s is %s", (url, site) => expect(siteOf(new URL(url))).toBe(site));
});

describe("sitesToRemember", () => {
  const link = new URL("https://www.jobboard.example/go/1");
  const current = new URL("https://careers.acme.com/apply");

  it("also remembers the link's site when it only passed the user on", () => {
    expect(sitesToRemember({ link, current, movedOn: false })).toEqual(["acme.com", "jobboard.example"]);
  });

  it("remembers only the site on screen after the user went there", () => {
    expect(sitesToRemember({ link, current, movedOn: true })).toEqual(["acme.com"]);
  });

  it("names a site once", () => {
    expect(sitesToRemember({ link, current: link, movedOn: false })).toEqual(["jobboard.example"]);
  });
});

describe("parseSites", () => {
  it("cleans what the file holds", () => {
    expect(parseSites({ openInBrowser: ["b.com", "a.com", "b.com", 3, "", null] })).toEqual(["a.com", "b.com"]);
    for (const bad of [null, undefined, [], {}, { openInBrowser: "a.com" }]) expect(parseSites(bad)).toEqual([]);
  });
});

describe("parseBounds", () => {
  it("follows the page's zoom", () => {
    expect(parseBounds({ x: 0, y: 56, width: 1000.4, height: 600 }, 1.5)).toEqual({ x: 0, y: 84, width: 1501, height: 900 });
  });

  it("refuses anything that isn't a place in the window", () => {
    for (const bad of [null, 1, {}, { x: 0, y: -1, width: 1, height: 1 }, { x: 0, y: 0, width: NaN, height: 1 }]) {
      expect(parseBounds(bad, 1)).toBeNull();
    }
  });
});

describe("plainUserAgent", () => {
  it("leaves out the app and Electron", () => {
    expect(
      plainUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Shortlisted/4.3.0 Chrome/134.0.0.0 Electron/35.7.5 Safari/537.36"
      )
    ).toBe("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36");
  });
});
