# Applying inside the desktop app

Open a job's form inside Shortlisted, with everything needed to apply beside it, in place of being sent to the browser and having to come back.

Agreed with the maintainer in January 2027. Built: [#157](https://github.com/anandanair/shortlisted/issues/157) (the site inside the app; `desktop/src/jobSites.ts`). Not built yet: [#158](https://github.com/anandanair/shortlisted/issues/158) (the Apply Kit beside it) and [#159](https://github.com/anandanair/shortlisted/issues/159) (attaching the resume). The issues have the "done when". This file holds what they share and why.

## How it goes

1. Press Apply. The job site opens inside Shortlisted, with the Apply Kit beside it.
2. Attach the resume with one button, copy what else the form asks for, and submit it yourself.
3. Press "Mark applied", then "Next job" or "Done".

## Decisions

| Decision | Why |
| :--- | :--- |
| A browser view in the desktop window | Many job sites refuse to be shown inside another page, so a frame won't work |
| Desktop app only | A browser tab and a phone can't show such a view. They keep today's way |
| Not a browser extension | It would keep the browser's sign-ins and passwords, but the user would still leave the app |
| Every site opens inside, with "Open in my browser", remembered per site | A site that doesn't work inside bothers the user only once |
| Sign-ins stay on that computer | Not in backups, data moves or sync |
| A job site gets nothing of Shortlisted | It is somebody else's page: no app bridge, no local server |
| The user fills in and submits. Only files are attached for them | A first version that shows which sites work, without wrong answers being sent |
| No database change, no new packages, nothing new sent to an AI | Not needed for this |

## Known limits

- The view doesn't have the browser's saved passwords, extensions or sign-ins.
- Some sign-in services, Google's among them, often refuse embedded browsers.
- Unattended runs only try made-up forms. Whether LinkedIn, Singpass and company forms work inside the app is for the maintainer to try with `npm run test-build`, best after #157 and before the rest.

## Left out for now

Filling in fields, AI answers typed into the form, submitting, detecting a submit, and a browser extension.
