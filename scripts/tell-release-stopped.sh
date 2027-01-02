#!/usr/bin/env bash
# Tells the maintainer that a release stopped, in an issue assigned to them. Started by
# .github/workflows/retry-release.yml, once rerunning doesn't help.
#
#   tell-release-stopped.sh <run id>
#
# Needs gh with GH_TOKEN, and GITHUB_REPOSITORY ("owner/name").
set -euo pipefail
shopt -s inherit_errexit

TITLE="A release stopped"
run="$1"
owner="${GITHUB_REPOSITORY%%/*}"

jobs="$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs?per_page=100" \
  --jq '.jobs[] | select(.conclusion != "success" and .conclusion != "skipped") | "- [\(.name)](\(.html_url))"')"
body="Something in the release didn't work, and rerunning it doesn't help by itself.

${jobs:-- No job started.}

[The whole run](https://github.com/$GITHUB_REPOSITORY/actions/runs/$run). What to do: [RELEASING.md](https://github.com/$GITHUB_REPOSITORY/blob/main/docs/RELEASING.md#if-a-release-stops). Close this issue when the release is out."

# One issue at a time. Only one that a workflow made: anyone can use the same title.
open="$(gh issue list --repo "$GITHUB_REPOSITORY" --state open --app github-actions --limit 100 --json number,title \
  --jq "[.[] | select(.title == \"$TITLE\")][0].number // empty")"
if [ -n "$open" ]; then
  gh issue comment "$open" --repo "$GITHUB_REPOSITORY" --body "$body"
else
  gh issue create --repo "$GITHUB_REPOSITORY" --title "$TITLE" --assignee "$owner" --body "$body"
fi
