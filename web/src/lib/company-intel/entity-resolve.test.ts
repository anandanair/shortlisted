import { expect, it } from "vitest";
import { parseJobUrlHints } from "./entity-resolve";

it("takes the company's website from a link to its own page, not from one to a job site", () => {
  const domain = (url: string) => parseJobUrlHints(url).domain;
  expect(domain("https://careers.example.com/jobs/1")).toBe("example.com");
  expect(domain("https://remoteok.com/remote-jobs/1")).toBeNull();
  expect(domain("https://freshremoteroles.com/jobs/example-studio-designer-1")).toBeNull();
  expect(domain("https://www.arbeitnow.com/jobs/companies/beispiel-klinik/pflegefachkraft-berlin-100001")).toBeNull();
  for (const host of ["www.arbeitnow.co.uk", "www.arbeitnow.fr", "www.arbeitnow.ch", "www.arbeitnow.nl"]) {
    expect(domain(`https://${host}/jobs/companies/beispiel-klinik/pflegefachkraft-berlin-100001`)).toBeNull();
  }
});
