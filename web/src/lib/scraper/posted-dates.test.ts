import { afterEach, expect, it, vi } from "vitest";
import { readPost } from "@/lib/queue/read";
import type { ClaimedJob } from "@/lib/queue/types";
import { listCompanyJobs } from "./ats-boards";
import { fetchCareersFutureJobDetails } from "./careers-future";
import { fetchRemoteOkList } from "./remote-feeds";

/** A date the site didn't give stays empty. */

afterEach(() => void vi.unstubAllGlobals());
const answer = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body))));
const text = "Care for patients on the ward, together with a small team of nurses and doctors. ".repeat(2);

it("MyCareersFuture: the date on the page, then the day it was created, then nothing", async () => {
  const read = async (metadata?: object) => {
    answer({ uuid: "1", title: "Nurse", description: `<p>${text}</p>`, metadata });
    return (await fetchCareersFutureJobDetails("1"))?.posted_at;
  };
  expect(await read({ newPostingDate: "2026-12-25", createdAt: "2026-11-01T08:00:00" })).toBe("2026-12-25");
  expect(await read({ createdAt: "2026-11-01T08:00:00" })).toBe("2026-11-01T08:00:00");
  expect(await read()).toBeNull();
});

it("RemoteOK: a job without a date stays on the list, without a date", async () => {
  answer([{ legal: "notice" }, { id: 1, position: "Nurse", company: "Acme" }]);
  expect(await fetchRemoteOkList(null)).toMatchObject([{ job_id: "remoteok_1", posted_at: null }]);
});

it("Greenhouse: an edit isn't a posting date", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL) =>
    String(url).includes("greenhouse")
      ? new Response(JSON.stringify({ jobs: [{ id: 1, title: "Nurse", updated_at: "2026-12-20" }, { id: 2, title: "Cook", updated_at: "2026-12-20", first_published: "2026-11-06" }] }))
      : new Response("", { status: 404 })
  ));
  expect((await listCompanyJobs("acme"))?.jobs.map((j) => j.posted_at)).toEqual([null, "2026-11-06"]);
});

it("company pages: the day we found a job isn't its posting date", async () => {
  answer({ id: 1, title: "Nurse", content: `<p>${text}</p>` });
  const job = { source: "greenhouse", listing_id: "gh_acme_1", posted_at: null, found_at: "2026-12-26T10:00:00Z" } as ClaimedJob;
  expect(await readPost(job, { linkedinConfig: {} as never })).toMatchObject({ kind: "read", post: { posted_at: null } });
});
