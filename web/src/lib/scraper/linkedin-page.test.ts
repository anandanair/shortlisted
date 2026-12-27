import { describe, expect, it } from "vitest";
import { linkedInJobState } from "./linkedin-page";

const URL_OF = (id: string) => `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`;

/** The parts of LinkedIn's page that matter, with its own class names and ids. */
const page = ({ id = "4499867261", topCard = "", text = "Care for patients." } = {}) => `
<section class="top-card-layout container-lined"><div class="top-card-layout__card">
  <h2 class="top-card-layout__title topcard__title">Nurse</h2>${topCard}
  <button data-semaphore-content-urn="urn:li:jobPosting:${id}">Report this job</button>
</div></section>
<div class="description__text"><div class="show-more-less-html__markup">${text}</div></div>
<ul><li><div data-entity-urn="urn:li:jobPosting:4111111111">A similar job</div></li></ul>
<code id="decoratedJobPostingId" style="display: none"><!--"${id}"--></code>`;
const state = (html: string, url: string | null = URL_OF("4499867261")) => linkedInJobState(html, url, "4499867261");

describe("linkedInJobState", () => {
  it("open: also with the ids of similar jobs on the page", () => expect(state(page())).toBe("open"));

  it("open: the description only quotes the words", () => {
    const text = "Roles marked 'No longer accepting applications' reopen in spring. This job is closed to agencies.";
    expect(state(page({ text }))).toBe("open");
  });

  it("closed: LinkedIn's banner, by its class in any language or by its words in the top card", () => {
    const banner = '<figure class="closed-job"><figcaption class="closed-job__flavor--closed">Bewerbungen geschlossen</figcaption></figure>';
    expect(state(page({ topCard: banner }))).toBe("closed");
    expect(state(page({ topCard: "<span>No longer accepting applications</span>" }))).toBe("closed");
  });

  it("other_job: sent to another address, or shown another job at the same one", () => {
    expect(state(page(), URL_OF("4222222222"))).toBe("other_job");
    expect(state(page(), "https://sg.linkedin.com/jobs/view/nurse-at-acme-4222222222?trk=x")).toBe("other_job");
    expect(state(page({ id: "4222222222" }))).toBe("other_job");
  });

  it("a page or address without a job id proves nothing", () => {
    expect(state('<div class="show-more-less-html__markup">Care for patients.</div>', null)).toBe("open");
    expect(state(page(), "https://www.linkedin.com/jobs/search")).toBe("open");
  });
});
