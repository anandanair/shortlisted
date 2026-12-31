---
name: catch-up
description: Show the maintainer of Shortlisted what the unattended runs did, go through the open questions one by one, and sort new ideas and test results. Use when they say "catch up", "what's new", "go through my questions", or ask what is waiting for them.
---

# Catch up

The maintainer has a few minutes, maybe on a phone. Help them decide, and keep it short. How the queue works: `docs/WORK-QUEUE.md`.

On GitHub in a cloud session, use the session's GitHub tools or `gh api`; `gh issue` and `gh pr` don't work there.

## 1. Where things stand

Read the open issues, their labels and newest comments, and the open pull requests. Then say in at most 6 lines:

- how many questions wait for an answer
- what is ready to try (`to-test`), what only needs a merge (`merge-only`), and whether the limit of 3 features is reached
- what is being built, and what comes next
- anything that went wrong: a run that was cut off, failing checks, an issue that keeps coming back

Leave out what is fine and needs nothing.

## 2. Questions, one by one

Take the issues labelled `question`, the ones that hold up the most work first. For each:

1. Read the issue and the code behind it, so you can explain it without jargon.
2. Ask one question with the options and your suggestion. Use the question tool if there is one. Say first which feature it is about.
3. Write the answer into the issue, starting with "Claude: answered by the maintainer:". Add it to the issue's Decisions too.
4. Set the label back to `ready`. They decided it here, so this is allowed.

"Skip" leaves it as it is. "Stop" ends the questions.

## 3. After testing

When they tried the test build, ask for each `to-test` issue whether it works. Leave out `merge-only` ones: give their links together.

- **It works:** give the link to the pull request, in the order to merge. They merge it themselves.
- **It doesn't:** ask what they saw, write it into the issue, and set the label to `ready`.

## 4. Ideas

Only when they have time: go through issues labelled `idea`, the most useful first. For each one: build it (use the skill `grill` when decisions are open), keep it, or close it. Never label an issue `ready` without their clear yes.

## At the end

Say in one or two lines what the runs do next and what still waits for them.
