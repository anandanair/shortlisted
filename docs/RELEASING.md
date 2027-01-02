# Releasing Shortlisted

Finished changes collect on the branch `next` and reach users once a week, on a fixed day. Merging `next` into `main` releases them: one merge, and the rest happens by itself. A release is never needed just to try something on your own computer.

## From change to release

1. **Work on a branch** from `next`. Add a notes fragment if users can notice the change ([how](../release-notes/README.md)).
2. **Try it** in the checkout, with a [copy of your app's data](DEVELOPMENT.md#working-next-to-an-installed-app).
3. **Merge it into `next`** when CI is green. This releases nothing. Work from the issue queue gets there by itself ([how](WORK-QUEUE.md#merging-into-next)).
4. **Try it in your installed app** if it only shows there, or if you want it before the release: [`npm run test-build`](DEVELOPMENT.md#trying-a-change-in-your-installed-app-windows) from `next`. `npm run test-build:undo` puts the official version back.
5. **On release day, merge `next` into `main`** with a merge commit. That is the release ([what happens then](#what-happens-after-the-merge)).

Nothing in `next` that users can notice means there is nothing for them to get. Skip that week.

## The day before

- [ ] Open the pull request from `next` into `main`. Do the version and the list of changes look right?
- [ ] Read the notes users will see in it, or on an up-to-date `next`: `npx tsx web/scripts/release-notes.ts next`
- [ ] Run `npm run test-build` from `next` and use the app: open Home, Jobs and Settings, let one search finish, and try each change in the notes.
- [ ] Something is wrong? Fix it on a branch, or take it out of `next`. If neither is quick, release a week later.
- [ ] From now until the release, only fixes for problems you found here should go into `next`.

## Release day

- [ ] Read the version and the notes in the pull request from `next` once more. After the merge there is no other moment to change them.
- [ ] Merge it with **Create a merge commit**. The release is out about half an hour later. Until then it is a draft that users don't see.
- [ ] Check that the [latest release](https://github.com/anandanair/shortlisted/releases/latest) is the new version and its notes read well.
- [ ] Update your installed app from inside the app, like a user would. **Settings → Finding Jobs → App updates** should show the new version, without "test build".
- [ ] Let one search finish in the updated app.

### What happens after the merge

[`release-please.yml`](../.github/workflows/release-please.yml) does this, without another click:

1. It opens the release PR, `chore(release): vX.Y.Z`, and merges it when its checks pass.
2. It makes the release as a draft, builds the installers, and publishes it when every file is there.
3. Meanwhile it files the notes under `release-notes/<version>.md`, with a small pull request that also merges by itself.
4. It merges `main` back into `next`.

So **every merge into `main` releases**, if it has a `feat`, `fix`, `perf` or `revert`. Urgent fixes too.

It needs the repository secret `RELEASE_PLEASE_TOKEN`: a fine-grained token of the maintainer for this repository, with read and write access to Contents, Issues and Pull requests. When it expires, releases stop until there is a new one.

### If a release stops

You get an issue, "A release stopped", with a link to what failed. Or open the run in [Actions](https://github.com/anandanair/shortlisted/actions/workflows/release-please.yml).

- **The checks of a pull request didn't pass:** look at the pull request. A one-time problem: rerun its checks, then **Re-run failed jobs** in the release run. If the code has to change, merge the fix into `main`; the release then goes on with it.
- **"Bad credentials" or "`RELEASE_PLEASE_TOKEN` is missing":** the token expired or is gone. Make a new one, save it as the secret, then **Re-run failed jobs**.

- **"was not acquired by Runner":** GitHub had no free machine. *Retry Stuck Release* reruns those jobs by itself, up to 6 times, so give it a few hours. After that, use **Re-run failed jobs**.
- **Any other error:** a real failure. Rerun the failed jobs if it was a one-time problem, such as a failed download. If the code has to change, fix it on `main` and release the next version; the draft can stay unpublished.

## Urgent fixes

Release on any day, without waiting, when users:

- lose data or could lose it,
- can't start or update the app, or
- get clearly wrong results.

Branch from `main` and open the pull request into `main`, so nothing from `next` goes out with it. Try the fix with `npm run test-build`, then merge it, and it is released by itself. `main` is merged back into `next` afterwards.

**A published release is broken?** Set it back to a draft, so nobody else gets it: `gh release edit vX.Y.Z --draft=true`. Then release the fix as a new version. Apps that already updated don't go back to an older version.

## Version numbers

The commits since the last release decide the number:

| Commit | Example | Next version |
| :--- | :--- | :--- |
| `fix:`, `perf:` | A filter works again | 4.1.1 → 4.1.2 |
| `feat:` | Something new for users | 4.1.1 → 4.2.0 |
| `feat!:`, `fix!:` | Users must do something, or lose something, when they update | 4.1.1 → 5.0.0 |
| `docs:`, `chore:`, `ci:`, `refactor:`, `test:` | Nothing users notice | No release |

A big feature is still `feat:`. Use `!` only when updating isn't a simple click for users.
