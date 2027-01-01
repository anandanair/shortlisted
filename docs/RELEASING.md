# Releasing Shortlisted

Finished changes collect on the branch `next` and reach users once a week, on a fixed day. A release is never needed just to try something on your own computer.

## From change to release

1. **Work on a branch** from `next`. Add a notes fragment if users can notice the change ([how](../release-notes/README.md)).
2. **Try it** in the checkout, with a [copy of your app's data](DEVELOPMENT.md#working-next-to-an-installed-app).
3. **Merge it into `next`** when CI is green. This releases nothing. Work from the issue queue gets there by itself ([how](WORK-QUEUE.md#merging-into-next)).
4. **Try it in your installed app** if it only shows there, or if you want it before the release: [`npm run test-build`](DEVELOPMENT.md#trying-a-change-in-your-installed-app-windows) from `next`. `npm run test-build:undo` puts the official version back.
5. **On release day, merge `next` into `main`** with a merge commit. This updates the release PR, `chore(release): vX.Y.Z`.
6. **Merge the release PR.**

Nothing in `next` that users can notice means there is nothing for them to get. Skip that week.

## The day before

- [ ] Open the pull request from `next` into `main`. Do the version and the list of changes look right?
- [ ] Read the notes users will see in it, or on an up-to-date `next`: `npx tsx web/scripts/release-notes.ts next`
- [ ] Run `npm run test-build` from `next` and use the app: open Home, Jobs and Settings, let one search finish, and try each change in the notes.
- [ ] Something is wrong? Fix it on a branch, or take it out of `next`. If neither is quick, release a week later.
- [ ] From now until the release, only fixes for problems you found here should go into `next`.

## Release day

- [ ] Merge the pull request from `next` with a merge commit.
- [ ] Check the release PR, then merge it. GitHub builds the installers (about 25 minutes) and publishes the release when every file is there. Until then it is a draft that users don't see.
- [ ] Check that the [latest release](https://github.com/anandanair/shortlisted/releases/latest) is the new version and its notes read well.
- [ ] Update your installed app from inside the app, like a user would. **Settings → Finding Jobs → App updates** should show the new version, without "test build".
- [ ] Let one search finish in the updated app.
- [ ] Merge the small pull request `chore(release-notes): file notes for vX.Y.Z`. Without it, these notes show up again in the next release.

### If the release stays a draft

Open the run in [Actions](https://github.com/anandanair/shortlisted/actions/workflows/release-please.yml).

- **"was not acquired by Runner":** GitHub had no free machine. *Retry Stuck Release* reruns those jobs by itself, up to 6 times, so give it a few hours. After that, use **Re-run failed jobs**.
- **Any other error:** a real failure. Rerun the failed jobs if it was a one-time problem, such as a failed download. If the code has to change, fix it on `main` and release the next version; the draft can stay unpublished.

## Urgent fixes

Release on any day, without waiting, when users:

- lose data or could lose it,
- can't start or update the app, or
- get clearly wrong results.

Branch from `main` and open the pull request into `main`, so nothing from `next` goes out with it. Merge the fix, try it with `npm run test-build`, then merge the release PR. Afterwards merge `main` into `next` (a run does this by itself).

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
