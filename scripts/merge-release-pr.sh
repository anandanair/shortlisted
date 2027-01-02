#!/usr/bin/env bash
# Merges a pull request that the release workflow made itself, once its checks pass.
# Used by .github/workflows/release-please.yml.
#
#   merge-release-pr.sh <branch> [<commit>]
#
# With <commit>, it only merges while main is still at that commit. Otherwise newer changes would
# go out without being in the changelog; the run for the newer commit takes care of it instead.
#
# Needs gh, GITHUB_REPOSITORY ("owner/name") and two tokens: MERGE_TOKEN is the maintainer's
# (RELEASE_PLEASE_TOKEN), because a merge with GITHUB_TOKEN doesn't start the next workflow.
# GH_TOKEN reads the checks.
#
# Writes "result" to GITHUB_OUTPUT: none (no open pull request), newer (main moved) or merged.
set -euo pipefail
# Otherwise a failed request inside $(...) would look like an empty answer.
shopt -s inherit_errexit

# The job in .github/workflows/ci.yml.
CHECK="Typecheck, lint, test, build"
POLL_SECONDS="${POLL_SECONDS:-20}"
START_TRIES=30  # 10 minutes for the check to show up
FINISH_TRIES=120 # 40 minutes in all

branch="$1"
expected_main="${2:-}"

finish() {
  echo "$2"
  echo "result=$1" >>"${GITHUB_OUTPUT:-/dev/null}"
  exit 0
}
fail() {
  echo "::error::$1"
  exit 1
}

# Only a branch of this repository: a fork can use the same branch name.
pr="$(gh pr list --repo "$GITHUB_REPOSITORY" --base main --head "$branch" --state open \
  --json number,headRefOid,title,isCrossRepository \
  --jq '.[] | select(.isCrossRepository | not) | "\(.number) \(.headRefOid) \(.title)"')"
[ -n "$pr" ] || finish none "No open pull request from $branch."
read -r number sha title <<<"$pr"
[ -n "${MERGE_TOKEN:-}" ] || fail "The secret RELEASE_PLEASE_TOKEN is missing, so #$number can't be merged. See docs/RELEASING.md."

echo "Waiting for the checks of #$number ($sha)."
for ((try = 1; ; try++)); do
  # A failed request is tried again: one hiccup shouldn't stop a release.
  check="$(gh api -X GET "repos/$GITHUB_REPOSITORY/commits/$sha/check-runs" -f check_name="$CHECK" \
    --jq '.check_runs | sort_by(.id) | last // empty | "\(.status) \(.conclusion)"')" || check="unknown"
  case "$check" in
    "completed success") break ;;
    completed*) fail "The checks of #$number didn't pass (${check#completed })." ;;
    "") [ "$try" -lt "$START_TRIES" ] || fail "The checks of #$number didn't start." ;;
  esac
  [ "$try" -lt "$FINISH_TRIES" ] || fail "The checks of #$number didn't finish in time."
  sleep "$POLL_SECONDS"
done

if [ -n "$expected_main" ]; then
  main="$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)"
  [ "$main" = "$expected_main" ] || finish newer "main has newer commits. Their own run goes on."
fi

# GitHub may still be working out whether it can be merged, so try a few times.
for try in 1 2 3; do
  if GH_TOKEN="$MERGE_TOKEN" gh pr merge "$number" --repo "$GITHUB_REPOSITORY" \
    --squash --match-head-commit "$sha" --subject "$title (#$number)"; then
    finish merged "Merged #$number."
  fi
  state="$(gh pr view "$number" --repo "$GITHUB_REPOSITORY" --json state --jq .state)"
  [ "$state" != "MERGED" ] || finish merged "#$number is already merged."
  [ "$try" -eq 3 ] || sleep "$POLL_SECONDS"
done
fail "#$number couldn't be merged."
