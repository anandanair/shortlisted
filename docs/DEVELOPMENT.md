# Developing Shortlisted

Shortlisted is a Next.js 16 (React 19) app in TypeScript, with background workers, an Electron desktop shell and two database modes behind one data API. For the full technical reference (schema, APIs, conventions), read [`memory/context.md`](../memory/context.md). To contribute, see [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## Architecture

```mermaid
graph TD
    subgraph Scraper ["Site readers (web/src/lib/scraper/)"]
        S[LinkedIn, CareersFuture,<br/>company boards, RemoteOK, Arbeitnow,<br/>FreshRemoteRoles] -->|impit TLS + cheerio + node-html-markdown| S_MD[Markdown job postings]
    end

    subgraph WebApp ["Next.js 16 app (web/)"]
        UI[App Router UI / Electron window] -->|Pages| Pages["/, /setup, /jobs/*, /resume-studio, /analytics, /settings"]
        API[Route handlers /api/*]
        LLM[LLM gateway<br/>web/src/lib/llm/gateway.ts] -->|Gemini / OpenAI / Anthropic / Fireworks / OpenAI-compatible| AI_OPS[Scoring, intel, tailoring, copilots]
        PDF[ATS PDF engine<br/>web/src/lib/pdf.ts] -->|PDFKit, in memory| RES_PDF[ATS PDFs]
    end

    subgraph Data ["Data (supabase-js everywhere)"]
        DB[(On this computer: PGlite db-host<br/>or Supabase PostgreSQL)]
    end

    subgraph Workers ["Workers (web/scripts/, bundled to web/dist-workers/)"]
        W1[visit: search, sort, read, score]
        W2[customize-resumes]
        W3[job-manager]
        W4[parse-resume]
    end

    subgraph Automation ["Scheduling"]
        TRAY[Electron tray / OS scheduler] --> Workers
        GH[GitHub Actions cron<br/>Supabase mode only] --> Workers
    end

    S --> DB
    API --> DB
    Workers --> DB
```

- **Database:** by default a local PGlite database served by a detached db-host process (`web/src/lib/db/`). With **Sync across devices**, Supabase. App code uses supabase-js in both modes; in local mode a fetch translator turns PostgREST calls into SQL.
- **Live updates:** Supabase Realtime, or polling `/api/local/changes` in local mode.
- **Demo mode:** a second local database (`.shortlisted/demo/`) seeded from a typed fixture (`web/src/lib/demo/`). The `shortlisted_demo` cookie routes one browser's requests to it.

## Run from source

```bash
git clone https://github.com/anandanair/shortlisted.git
cd shortlisted
npm run install:web
npm run dev
```

Open [http://localhost:3000/setup](http://localhost:3000/setup).

- **Local database (default):** nothing to configure. Choose **On this computer** in setup. Data lives in `.shortlisted/db`; set `SHORTLISTED_DB_MODE=local` to skip the choice.
- **Supabase:** create a free project, run [`supabase_setup/init.sql`](../supabase_setup/init.sql) in the SQL Editor, then add to `web/.env.local`:
  ```env
  NEXT_PUBLIC_SUPABASE_URL="https://<YOUR_PROJECT_ID>.supabase.co"
  NEXT_PUBLIC_SUPABASE_ANON_KEY="sb_publishable_..."
  SUPABASE_SERVICE_ROLE_KEY="sb_secret_..."
  ```
  AI keys and preferences live in the `app_settings` table, not in env files.

## Working next to an installed app

If you also use the installed Shortlisted app on the same computer, let that one look for jobs and give your checkout a copy of its data:

```bash
npm run dev:pull-data    # the installed app must be open
```

- It replaces the checkout's database (`.shortlisted/db`) with a copy of the installed app's. It never writes to the installed app. The checkout's previous database stays in `.shortlisted/db-backups/db.before-restore` until the next pull.
- It adds `SHORTLISTED_BACKGROUND_RUNS=off` to `web/.env.local`, so the checkout never searches by itself: no hourly run and no search after the server starts. Without it both copies search and both use your AI key. Searches you start yourself (**Find new jobs**, `npm run visit -- --now`) still run and still cost tokens.
- To test the automatic runs themselves, set it to `on` for a while.
- The installed app usually has port 3000, so `npm run dev` picks the next free one. Check the address it prints.

Pull again whenever you want fresh data, usually when you start a new branch. Migrations from your branch run on the copy only.

## Trying a change in your installed app (Windows)

Some changes only show in the real app: the installer, the tray, start at login, notifications, the hourly search. To try them, or to use a fix before its release:

```bash
npm run test-build         # build this checkout and install it over your Shortlisted app
npm run test-build:undo    # put the latest official release back
```

- It asks before it installs, waits for a running search, closes the app and copies your database to `db-backups` in the app's data folder (the last 3 are kept). It never kills the app: if the app doesn't close, it stops and nothing has changed.
- **Settings → App updates** shows "test build" and the commit. The version number stays the same, so the next release is offered as a normal update.
- Undo keeps your data. `npm run test-build:undo -- --restore-data` also puts back the backup from before the last test build; anything you did in the app since then is lost.
- Merge a branch with database changes first, or try it in the checkout. Your app applies each database change once, so if you edit it later, your database keeps the old form. The command warns you about this.
- An app without the close request (v4.1.1 and older) has to be quit from its tray icon while the command waits.

To work on the command itself, add `--trial`: it uses "Shortlisted Trial", a separate app with its own data, and never touches your own. Undo then needs `--installer <file>`. Uninstall it from Windows Settings afterwards and delete `%APPDATA%\shortlisted-trial`.

## Adding a job site

A site with a JSON or RSS feed needs a description, not code.

1. Read its terms. Feeds only, and only when this use is allowed.
2. Copy `web/src/lib/scraper/sources/definitions/arbeitnow.json` to `<id>.json` and change it. All fields and rules are in `definition.ts` next to that folder. The id is saved in the database, so it can never change later. A site that filters by its own fields of work gets a list with `{tag}` and `tags`, which turns the plan's tags into the site's words, like in `fresh_remote_roles.json`. When some lists come without the texts, `page` says where one job is read by its id, also like there.
3. Add it to `definitions/index.ts` (one import, one line).
4. `npm test` says what is wrong with it, in plain words. A country no other site covers also needs its names in `web/src/lib/plan/countries.ts`.
5. Add a small made-up sample of the feed in `samples/` and a test like the one for Arbeitnow in `reader.test.ts`. Tests never call the real site.
6. Read the real feed once by hand and compare it with the sample. Look at where the jobs link to (other addresses of the site go in `hosts`) and whether some texts come escaped.

In existing plans the new site is listed, switched off.

## Commands

Run from the repository root:

```bash
# App
npm run dev              # dev server (http://localhost:3000)
npm run dev:pull-data    # copy the installed app's data into this checkout
npm run build            # production build
npm run start            # production server
npm run typecheck        # TypeScript (app + tests)
npm run lint             # ESLint + theme color token check
npm test                 # Vitest

# Packaging
npm run build:workers    # bundle workers into web/dist-workers/*.cjs
npm run build:desktop-resources
npm --prefix desktop run dist:win   # Windows installer (dist:mac on macOS)
npm run test-build                  # install this checkout over your Windows app (see above)
npm run test-build:undo             # back to the latest official release

# Pipeline
npm run visit            # one visit to the job sites (-- --now ignores the pace)
npm run customize        # tailor resumes for jobs marked as interested
npm run manage           # expire stale listings
npm run pipeline         # the hourly task: migrate → visit → tailor → check for closed jobs
npm run migrate          # apply pending database migrations
npm run parse-resume     # parse resume.pdf into base_resume

# README images
npm run screenshots      # see below
```

## GitHub Actions workflows (Supabase mode)

| Workflow | Schedule (UTC) | Purpose |
| :--- | :--- | :--- |
| [`scrape_jobs.yml`](../.github/workflows/scrape_jobs.yml) | `12 * * * *` | One visit to the job sites, for every site in the plan. Only one of its four jobs runs. |
| [`score_jobs.yml`](../.github/workflows/score_jobs.yml) | `17 */4 * * *` | Nothing: jobs are scored when they are read. Kept because a fork's sync can't change workflow files. |
| [`hourly_resume_customization.yml`](../.github/workflows/hourly_resume_customization.yml) | `47 */4 * * *` | Tailors resumes for jobs marked as interested. |
| [`job_manager.yml`](../.github/workflows/job_manager.yml) | `25 17 * * *` | Checks postings are still open and expires old ones. |
| [`sync_upstream.yml`](../.github/workflows/sync_upstream.yml) | `35 18 * * *` | Keeps forks in sync with upstream. |

The workflows skip themselves after you move your data to this computer.

Don't edit `scrape_jobs.yml` or `score_jobs.yml`: GitHub doesn't let the daily sync update workflow files, so a changed one stops the updates of every fork. Change what their commands do instead (`web/src/lib/system/github-visit.ts`).

## README screenshots and GIF

The README images are taken from demo mode, so they never show anyone's real data:

```bash
npm run build
npx --prefix web playwright install chromium   # once
npm run screenshots                            # or: npm run screenshots -- shots | gif | social | <shot name>
```

[`web/scripts/capture-screenshots.ts`](../web/scripts/capture-screenshots.ts) starts the production build on a temporary data folder, turns on demo mode, resets the sample data and writes to `docs/images/`:

- `<shot>-light.png` and `<shot>-dark.png` at 1440×900 @2×, used in `<picture>` tags
- `demo.gif`, the hero tour
- `social-preview.png` (1280×640), to upload in the repository's **Settings → Social preview**

To change what's shown, edit the demo fixture in `web/src/lib/demo/fixture/` or the shot list in the script.
