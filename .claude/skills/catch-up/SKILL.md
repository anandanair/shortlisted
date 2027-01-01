---
name: catch-up
description: Show the maintainer of Shortlisted what the unattended runs did and go through everything that waits for them, including open questions, test results and ideas. Use when they say "catch up", "what's new", "go through my questions", or ask what is waiting for them.
---

# Catch up

The maintainer has a few minutes, maybe on a phone. Help them decide, and keep it short. How the queue works: `docs/WORK-QUEUE.md`.

One catch-up covers everything that waits for them: go through every step without being asked. "Skip" leaves one thing as it is. "Stop" ends the catch-up.

On GitHub in a cloud session, use the session's GitHub tools or `gh api`; `gh issue` and `gh pr` don't work there.

## 1. Where things stand

Read the open issues, their labels and newest comments, and the open pull requests. Then say in at most 8 lines:

- how many questions wait for an answer
- what is in `next` (`in-next`), with the link to the release pull request, and whether the limit of 5 features is reached
- an urgent fix that waits for their merge (`to-test`)
- what is being built, and what comes next
- anything that went wrong: a run that was cut off, failing checks, an issue that keeps coming back
- what else only they can close (see step 4)
- how many ideas wait

Leave out what is fine and needs nothing.

## 2. Questions, one by one

Take the issues labelled `question`, the ones that hold up the most work first. For each:

1. Read the issue and the code behind it, so you can explain it without jargon.
2. Ask one question with the options and your suggestion. Use the question tool if there is one. Say first which feature it is about, and whether a run will take the suggestion if they don't answer.
3. Write the answer into the issue, starting with "Claude: answered by the maintainer:". Add it to the issue's Decisions too.
4. Set the label back to `ready`. They decided it here, so this is allowed.

## 3. What is in `next`

Ask whether anything is wrong with what they tried or use. For each problem, ask what they saw and write it into the issue. Serious: take the change out of `next` ("Looking after `next`" in the work queue doc). Then set the label to `ready`, and add `bug` and `urgent` only if users of the released app have it too.

Nothing wrong and they want to release: give the link to the release pull request. They merge it themselves, with a merge commit.

## 4. Other things waiting

Pull requests and issues that the runs leave alone, such as a pull request from another session or a request from someone else. The bug hunt log isn't one. For each: say what it is and what you suggest, and do what they decide. Never merge someone else's pull request.

## 5. Ideas

Go through the issues labelled `idea`, the most useful first. For each one, say what it means for users and what you suggest, then ask: build, keep or close.

- **Build:** use the skill `grill` when decisions are open. Never label an issue `ready` without their clear yes.
- **Keep:** comment "Claude: kept by the maintainer" with the date. Later catch-ups leave it out, unless it has a newer comment or they ask for kept ideas.
- **Close:** close the issue.

## At the end

Say in one or two lines what the runs do next and what still waits for them.
