---
name: grill
description: Interview the maintainer about an idea, feature or change for Shortlisted until every decision is made, then turn it into GitHub issues for the work queue. Use when they say "grill me", want to brainstorm or plan something, or want to turn an issue labelled "idea" into work.
---

# Grill

Turn an idea into issues that an unattended run can build without asking. The maintainer is here now and won't be later, so find the open questions now.

## Before asking

1. Read `AGENTS.md`, `memory/context.md` and the parts of the code and docs the idea touches. Look for an issue about it.
2. Find out every fact yourself. Ask only for decisions.
3. Say in a few lines what you found that matters, in plain words. Mention it when the idea already exists in part, or when something smaller would do.

## Asking

- **One question at a time**, the one others depend on first. Use the question tool if there is one, otherwise write the options as a short list. The maintainer may be on a phone: keep it short.
- 2 to 4 real options, each with what it means for users and for the work. Put your suggestion first and say why.
- Each question has to make sense by itself, without the text before it.
- Say so when an answer doesn't fit an earlier one, or when you think it is a mistake. Once.
- Cover what an unattended run would otherwise have to ask: who it is for, what they see, what happens to existing users and their data, empty and error cases, database changes, new packages, what is sent to an AI, what is left out, and how to tell that it is done.
- Stop when nothing important is open. Don't ask about things that are easy to change later; choose, and list them.

## Finishing

1. Sum up all decisions, your own small choices, and what is left out. Ask if this is right.
2. After a yes, make the issues. **Split big work into parts that are each useful and testable alone.** A part that needs another says "Depends on #n".
3. Ask whether to label them `ready`. Without a clear yes in this conversation they get `idea`.

Issues are public: no personal details, job search data, keys or security problems. On GitHub in a cloud session, use the session's GitHub tools or `gh api`; `gh issue` doesn't work there.

**Issue format:**

```md
## What and why
Two or three sentences, from the user's side.

## Decisions
- Everything that was decided, one line each.

## Done when
- Things someone can check.

## Left out
- What this issue doesn't do.

## Where to look
- Files or docs that matter, with one line each.

Depends on #n
```

A decision that shapes more than one issue also goes into a document in `docs/`, on a branch with a pull request.
