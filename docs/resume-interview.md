# AI resume interview

Add or improve one experience or project in the master resume by answering questions, in place of explaining it to an outside chatbot and pasting the answer back.

Agreed with the maintainer in December 2026 and built in [#76](https://github.com/anandanair/shortlisted/issues/76), which improves an existing entry, and [#77](https://github.com/anandanair/shortlisted/issues/77), which adds a new one. The issues have the "done when". This file holds what both share and why.

## How it goes

1. Start from an entry ("Improve with AI") or next to the add buttons ("Add with AI"). A new entry starts with a short form: company, title and dates, or project name, date and "Done at".
2. Optionally say what you want, and paste background material. Without a request, the AI looks for the weak spots itself.
3. One question at a time, with options and your own words. At most 12, and "Draft it now" is always there.
4. Check the draft line by line, next to the old text when there is one. Keep, drop, edit, or say what is wrong.
5. Accepted text goes into the editor. You save as usual.

## Decisions

| Decision | Why |
| :--- | :--- |
| Small focused interviews, one entry each, not a rewrite of the whole resume | That is how people change a resume: a new project, one role that reads badly |
| It writes bullets, tools and private notes | Tailoring reads private notes, so details that don't fit a bullet aren't lost |
| Only the answers, the pasted text and the entry itself are sources. Numbers and tools that can't be traced are marked, in code | The master resume is what every tailored resume is checked against, so a made-up claim here would pass every later check |
| Nothing changes until accepted, and saving stays a separate step | It is the user's resume |
| A half-finished interview stays in the browser | No database change. Carrying it to another device wasn't worth one |
| Uses the main AI, about one call per question | No new service or key. It counts toward the same limits as tailoring |
| Contact details are never sent | The same rule as everywhere in the app |

## Left out for now

Custom sections, the summary, reading links, carrying an interview to another device, and one interview for several entries.

The planning interview (`web/src/lib/plan/interview/`) is the model for the question rules.
