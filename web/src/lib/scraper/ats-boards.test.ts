import { afterEach, expect, it, vi } from "vitest";
import { fetchAshbyJobDetails, fetchGreenhouseJobDetails, fetchLeverJobDetails } from "./ats-boards";
import { fetchCareersFutureJobDetails } from "./careers-future";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("leaves no HTML tags in Greenhouse descriptions, though Greenhouse sends them escaped", async () => {
  const content = "&lt;h2&gt;Who we are&lt;/h2&gt;&lt;p&gt;Nurses &amp;amp; carers&lt;/p&gt;";
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: 1, title: "Ward Nurse", content }))));
  expect((await fetchGreenhouseJobDetails("acme", "1"))?.description).toBe("## Who we are\n\nNurses & carers");
});

it("only gives a work setup that the site states, whatever words are in the text", async () => {
  const answer = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body))));
  const text = "Give patients remote access to their files. No hybrid cars.";

  answer({ id: 1, title: "Nurse", content: text, location: { name: "Leeds" } });
  expect((await fetchGreenhouseJobDetails("acme", "1"))?.workplace_type).toBeNull();
  answer({ id: 1, title: "Nurse", content: text, location: { name: "Remote - UK" } });
  expect((await fetchGreenhouseJobDetails("acme", "1"))?.workplace_type).toBe("remote");

  for (const [stated, setup] of [["on-site", "onsite"], ["hybrid", "hybrid"], ["remote", "remote"], ["unspecified", null]]) {
    answer({ id: "1", text: "Nurse", description: text, workplaceType: stated, categories: { location: "Leeds" } });
    expect((await fetchLeverJobDetails("acme", "1"))?.workplace_type).toBe(setup);
  }
  for (const isRemote of [true, false]) {
    answer({ jobs: [{ id: "1", title: "Nurse", location: "Leeds", isRemote, descriptionHtml: text }] });
    expect((await fetchAshbyJobDetails("acme", "1"))?.workplace_type).toBe(isRemote ? "remote" : null);
  }
  answer({ uuid: "1", title: "Nurse", description: text });
  expect(await fetchCareersFutureJobDetails("1")).toMatchObject({ workplace_type: null });
});
