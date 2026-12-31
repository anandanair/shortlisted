# Phase 3 plan: job sites as data

> Decisions agreed 2026-12-31. The goals are in [job-finding-roadmap.md](job-finding-roadmap.md) (Phase 3), the first idea in [ai-job-search-analysis.md](ai-job-search-analysis.md) (S1, S5). Where those say something else, this document wins: they were written before the job queue.

**Goal:** adding a job site that offers a feed means adding a description (one JSON file), not code.

**Branch:** `feat/job-sources`. One branch, one pull request at the end. The maintainer merges it.

## Status

A run takes the first step that isn't ticked. Tick a step in the same commit that finishes it.

- [x] 0. Plan and samples
- [x] 1. One list of job sites
- [x] 2. Today's sites behind `JobSource`
- [x] 3. Descriptions and the JSON reader
- [x] 4. RemoteOK as a description
- [x] 5. The RSS reader
- [x] 6. Arbeitnow, and how plans get new sites
- 7. We Work Remotely: left out for now, nothing to do
- [x] 8. Noticing broken sites
- [x] 9. Broken sites in the Report
- [x] 10. Finish and open the pull request

### Questions

None. A run that meets a decision this plan doesn't cover writes it here, with its suggestion, and stops.

### Run in progress

None.

### Run log

One line per run: date, steps finished, anything odd.

- 2026-12-31: plan and samples written.
- 2026-12-31: steps 1 to 6 and 8 to 10 finished, draft pull request #68 opened. Choices the plan left open are listed there. No real job site was asked.

---

## How a run works

1. Check out `feat/job-sources` and pull. Runs start every hour, so make sure only one works at a time:
   - If "Run in progress" above holds a time less than 3 hours old, another run is busy: change nothing and stop. An older time is from a run that was cut off, so ignore it.
   - Otherwise put the current UTC time there (`date -u +%Y-%m-%dT%H:%MZ`), commit as `chore: start a Phase 3 run` and push at once. If the push is refused, another run was faster: stop, and don't force it.
   - Set the time again with every later commit. Put "None." back in the last commit, also when stopping early with a question.
2. Read `AGENTS.md`, `memory/context.md` and this file. They are the rules.
3. Merge `origin/main` when it has moved. If a conflict isn't obvious, undo the merge, write it under Questions and stop.
4. Run `npm run install:web`, then the checks below, before changing anything. If they already fail, write that under Questions and stop.
5. Do the next step. Commit and push to `feat/job-sources` when its checks pass. Go on with the next step while there is room.
6. Before ending, add a line to the run log, set "Run in progress" to "None." and push. Never leave unfinished work in a commit that ticks a step.

**Checks for every step:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. All must pass. Never skip, weaken or delete a test to get there. If the same check still fails after three honest tries, write down what was tried under Questions and stop.

**Never:**
- merge anything, push to another branch, or touch releases, `CHANGELOG.md` or version numbers
- change `.github/workflows/` (forks can't receive changed workflow files)
- change LinkedIn's pacing: `linkedin-transport.ts`, `linkedin-pause.ts`, `cooldowns.ts`, `queue/linkedin-limit.ts`, `queue/pace.ts`
- change the database. This phase needs no migration. If a step seems to need one, that is a question
- send requests to job sites. Tests use the samples in `web/src/lib/scraper/sources/samples/`
- add a dependency. `cheerio` already reads XML

**Commits:** Conventional Commits, one or more per step. No co-author line and no AI attribution.

---

## Decisions

1. **Formats:** JSON and RSS. Job data embedded in web pages and reading fields out of HTML wait for Phase 4.
2. **Today's sites:** all go behind one interface. Only RemoteOK becomes a description. LinkedIn, MyCareersFuture and company pages stay code.
3. **New site:** Arbeitnow (JSON). We Work Remotely (RSS) is left out for now, so RSS is only tested with a sample.
4. **Existing plans:** new sites are listed, switched off. Nobody's searches change without their choice. **New plans:** switched on where they fit.
5. **Outside a site's countries:** it is hidden, like MyCareersFuture outside Singapore.
6. **Broken site:** one extra test request, then a line in the Report with a button that opens a pre-filled GitHub issue. The app tries again every day, and the line goes away by itself.
7. **Description version per job:** moved to Phase 4, when descriptions update separately from the app.
8. **Where descriptions live:** JSON files in this repo. Phase 4 moves them to their own repo, so the format already has a version, countries, languages and kinds of work.

## The code today

- **Searching:** `web/src/lib/queue/find.ts` has one function per site. `visit.ts` picks them in `searchEasySites` and `searchLinkedIn`.
- **Reading a job:** `web/src/lib/queue/read.ts`, one branch per site.
- **Site names are written out in many places:** `PLAN_SOURCES` (`plan/types.ts`), `SITE_SOURCES` and `siteOf` (`queue/sites.ts`), `QueueSource` (`queue/types.ts`), `SOURCE_NAMES` (`plan/labels.ts`), `SOURCE_REASONS` (`plan/from-settings.ts`), `OFF_REASONS` and `suits` (`plan/prepare.ts`), `FirstRunSiteId` and `FIRST_RUN_SITE_LABELS` (`setup/firstRunProgress.ts`), `SEARCHED_BY_PLACE` (`queue/sort.ts`), `SOURCE_LABELS` (`sightings/performance.ts`), `PROVIDER_OPTIONS` (`components/jobs/useJobFilters.ts`), `providerName` (`JobDetailView.tsx`), `jobFormUrl` (`apply/job-link.ts`), `JobPipelineCard.tsx` with `supabase/queries.ts`, and the demo (`demo/fixture/queue.ts`).
- **Feeds without a search already work:** the queue asks about each place once, ranks titles cheaply and opens only promising jobs (`queue/sort.ts`, `queue/next.ts`). RemoteOK is read this way.

---

## Steps

### 1. One list of job sites

No change in behaviour. `web/src/lib/scraper/sources/registry.ts` says once, for each site: id, name, its queue sources, the reasons shown in the plan, and whether it is searched by place. The places above read it.

- The registry is used by client components, so it must not import any code that fetches.
- Labels that differ today stay as they are ("Company career pages" in the plan, "Company job boards" in progress).
- Saved values stay valid: ids, `goal_<site>` keys, `provider` and `source` in the database.

**Done when:** a new site's name and texts are written in one place, and a test checks that every site has them.

### 2. Today's sites behind `JobSource`

No change in behaviour. One interface in `web/src/lib/scraper/sources/`, with a module per site. Suggested shape, to adjust where the code asks for it:

```ts
interface JobSource {
  id: PlanSourceId;
  /** Search words, tags or lists to read in this visit. */
  due(ctx: DueContext): string[];
  find(ctx: FindContext, due: string[]): Promise<FindResult>;
  read(job: ClaimedJob, ctx: ReadContext): Promise<ReadResult>;
}
```

- `find.ts` keeps what all sites share: `storePage`, `finishWord`, `FindResult`.
- LinkedIn's module only wraps what is there. Its guard, pause and daily limit are passed in, and `visit.ts` keeps its own order for LinkedIn.
- The existing tests in `find.test.ts` and `visit.test.ts` keep their expectations. Only imports and calls may change.

**Done when:** `visit.ts` and `read.ts` no longer choose by site name, apart from LinkedIn's own order.

### 3. Descriptions and the JSON reader

`definition.ts` holds the type and a validator with clear messages, `reader.ts` reads one list. Descriptions are in `web/src/lib/scraper/sources/definitions/*.json`. Example:

```json
{
  "schemaVersion": 1,
  "id": "arbeitnow",
  "name": "Arbeitnow",
  "homepage": "https://www.arbeitnow.com",
  "terms": { "url": "https://www.arbeitnow.com/api/job-board-api", "checkedOn": "2026-12-31" },
  "covers": { "countries": ["DE", "GB", "FR", "CH", "NL"], "remoteOnly": false, "languages": ["de", "en"], "fields": [] },
  "reason": "Jobs in Germany and nearby countries",
  "format": "json",
  "lists": [{ "name": "newest", "url": "https://www.arbeitnow.com/api/job-board-api?page={page}", "firstPage": 1, "maxPages": 3 }],
  "items": "data",
  "idPrefix": "arbeitnow_",
  "maxAgeDays": 30,
  "job": {
    "id": { "from": "slug" },
    "title": { "from": "title" },
    "company": { "from": "company_name" },
    "location": { "from": "location" },
    "url": { "from": "url" },
    "postedAt": { "from": "created_at", "as": "unix_seconds" },
    "description": { "from": "description", "as": "html" },
    "workplace": { "from": "remote", "map": { "true": "remote" } }
  }
}
```

- **A small fixed set of rules:** `text`, `html` (to Markdown with the existing helper), `date`, `unix_seconds`, `number`, a value map, a default, and "before" or "after" the first separator. No patterns, no expressions, nothing that runs.
- Unknown values are `null`, never invented. An item without id, title or company is left out, and one bad item never stops the others.
- Only `https`, only the hosts named in the description, redirects included. A time limit and a size limit per page (10 MB).
- Lists are read once a day (`search_term_runs`, as today), up to `maxPages`, stopping at a page with nothing new. 2.5 seconds between pages.
- The User-Agent is the honest one RemoteOK's code uses today.
- The result says why a list failed: refused, not found, no answer, or not the expected shape. Step 8 needs that.

**Done when:** the validator refuses each kind of mistake with a readable message, and the reader is tested against `samples/arbeitnow.json`.

### 4. RemoteOK as a description

- **First** write a test that saves what `fetchRemoteOkList` gives for `samples/remote-ok.json` with a fixed date. **Then** the reader has to give exactly the same, odd details included (salary 0, "Remote Worldwide", the text used when a job has none).
- The format needs lists per tag (`?tag={tag}`), with the tags from `remoteOkLists`.
- Then delete `remote-feeds.ts`.

**Done when:** the comparison and the RemoteOK test in `find.test.ts` pass with the hand-written code gone.

### 5. The RSS reader

Same description, `"format": "rss"`, read with `cheerio` in XML mode. `from` names a child element of the item. No RSS site is added in this phase, so the test uses its own description with `samples/we-work-remotely.rss`: company and title split at the first `": "`, HTML in the text decoded once, jobs older than `maxAgeDays` left out.

**Done when:** both formats give the same kind of result, and the rest of the app can't tell them apart.

### 6. Arbeitnow, and how plans get new sites

**Site:** the description from step 3. Its feed has no search (extra parameters are ignored), 300 jobs a page with full text, newest first. An empty location is unknown.

**Plans** (`planSources` in `plan/prepare.ts`):
- A plan that already has a list of sites gets a new one **switched off**. Today a missing site gets the default for new plans on the next save, so this needs care and a test: open an old plan, change something else, save, and the new site is still off.
- `getPlanView` lists the new site for existing plans before any edit, without saving anything and without looking like a change in the before and after view.
- A plan made for the first time gets it switched on when the place is in one of its countries. Follow the path from setup (`Step4LookFor.tsx`, `draft.ts`) to be sure which case is which.

**Countries:** the app has no country for most places ("Berlin" is free text). Add a small table from country code to the names people type: English, local, and the largest cities. Match whole words. An unknown place counts as not covered. `isSingaporePlan` uses the same table.

**Elsewhere:** the source filter on Jobs, the job page, Analytics (count it with a plain query, not a changed database function), goals per site, the demo.

**Done when:** a Berlin plan made today has Arbeitnow on, an existing Berlin plan has it listed and off, and a Singapore plan doesn't show it.

### 7. We Work Remotely: left out for now

Decided 2026-12-31. Don't add it. Its [feed page](https://weworkremotely.com/remote-job-rss-feed) allows use with links back, but its [API terms](https://weworkremotely.com/api-terms-and-guidelines) are strict about storing data. The RSS reader from step 5 is still built, so this or another RSS site can be added later with a description.

### 8. Noticing broken sites

`web/src/lib/scraper/sources/health.ts`: pure functions, fed by the visit. No new table.

| What the site did | Result |
| :--- | :--- |
| Answered in an unexpected shape, or the address is gone (404, 410) | Suspicious |
| Gave no jobs, though it gave some in the last 14 days (`job_queue`) | Suspicious |
| Most items miss a title or company, hold leftover HTML, or link to another site | Suspicious |
| Refused, asked to slow down, or didn't answer (403, 429, 5xx, timeout) | Not proof. Broken only when no list worked for 3 days (`search_term_runs`) |

- A suspicious site gets **one** test request: the first page of its first list, or a common search word on MyCareersFuture. Only a second bad answer means broken.
- A broken site is left alone until the next day, so there is at most one test request a day.
- The result goes into the visit's metrics as `brokenSites: { site, kind }[]`, next to `problems`.
- **Checked:** RemoteOK, Arbeitnow, MyCareersFuture. **Not checked:** LinkedIn (it has its own pause) and company pages (an empty one is normal).

**Done when:** each row of the table has a test, and a day with a quiet but healthy site gives no message.

### 9. Broken sites in the Report

- One line per broken site in the day's report, in plain words: "Arbeitnow isn't working right now. We try again every day." The Report button counts it as something to look at.
- A "Tell the developers" button opens a pre-filled GitHub issue, built like `shareIssueUrl` in `sightings/performance.ts`: site, kind of problem, date, app version. No search words, no plan, no job, nothing about the user.
- Follow `AGENTS.md` points 7 and 8: as little text as possible, plain words, toasts only.
- The demo gets one example, so the screen can be tried.

**Done when:** the line shows for a broken site, is gone on a day the site works, and a test checks what the issue text contains.

### 10. Finish and open the pull request

- `memory/context.md` (how job sites work now), one row in `memory/progress_latest.md`, Phase 3 ticks in the roadmap.
- `docs/DEVELOPMENT.md`: how to add a job site with a description, in a few lines.
- `release-notes/next/feat-job-sources.md`: the new site and the broken-site line, in users' words.
- Read the whole diff once more against this plan, and fix what doesn't match.
- Open a **draft** pull request to `main`. Its text says what changed, lists what to try by hand (below), and names anything left out.

---

## To try by hand before merging

1. An existing plan: Arbeitnow is hidden outside its countries, or listed and off inside them, and searches work as before on all of today's sites.
2. RemoteOK on: new jobs arrive with their text.
3. A test plan for Berlin: Arbeitnow is on and brings jobs. The samples are made up, so this is the first contact with the real feed.
4. The demo's report: the broken-site line and its button.

## Not in this phase

The separate index repo, updating descriptions without an app update, "Add a job site" in Settings, web page formats, description versions per job, and compiling the plan into each site's own search terms (still open in Phase 2).
