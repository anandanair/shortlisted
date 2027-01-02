# The work queue with a `next` branch

Decided on 2026-12-31. The `next` branch (#83) is built: [WORK-QUEUE.md](WORK-QUEUE.md) and [`AGENTS.md`](../AGENTS.md) say how it works. So is releasing with one merge (#89): [RELEASING.md](RELEASING.md). The weekly page (#85) and the overnight install (#87) aren't built yet.

## Why

The unattended runs build, review and test well. Merging each pull request, trying each change and reading all of it is what holds them up. The aim: the maintainer uses the app as usual, reads one short page a week and merges once.

## The `next` branch (#83)

- Work that passed review, testing and the checks merges into `next` by itself. New work starts from `next`, and `test/next` goes away.
- Only the queue's own work merges by itself. Outside contributions wait for the maintainer, because `next` will run on their computer.
- Everything goes into `next`, docs included. Only `next` and urgent fixes go into `main`.
- Claude handles clashes and the merge order.
- Database changes wait as a question until the maintainer says yes, because an installed app applies each one only once.
- To take a change out, Claude reverts it on `next`. To bring it back, the revert is reverted.
- An issue in `next` shows as `in-next`. It counts as done for work that depends on it, and closes on release.
- Claude pauses features when 5 unreleased ones are in `next`. Bugs don't count.

## Releasing (#89)

- One merge: `next` into `main`, with a merge commit, so the version comes out right. That pull request shows the version, the release notes and the results of the release-day checks.
- The release pull request and the one that files the notes then merge by themselves.
- So every merge into `main` releases.
- An urgent fix goes straight into `main`, and `main` is copied back into `next`.

## Less waiting and reading

- A bug with steps to reproduce and one obvious right answer is built without the maintainer's yes (#84).
- A problem is reported by telling any session "this is wrong: …". It becomes an urgent bug, and a serious one is taken out of `next` (#84).
- A question whose answer is easy to undo takes Claude's suggestion after a day (#84).
- One page a week lists what changed, with at most one "look at" or "decide" per change (#85).
- The tester gets a separate AI key with a low spending cap, used only with made-up data (#86).
- A task on the maintainer's Windows computer installs the `next` build overnight, after a backup (#87). It is accepted that this runs builds no person has tried.

## Needed from the maintainer

- A `RELEASE_PLEASE_TOKEN` secret (added on 2027-01-02). Without it, CI doesn't run on the release pull request, and a merge made by a workflow doesn't start the release. It has to be renewed when it expires.
- Workflow changes are made in a live session: unattended runs may not change `.github/workflows/`.
