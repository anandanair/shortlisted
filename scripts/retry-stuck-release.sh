#!/usr/bin/env bash
# Reruns release builds that got no machine from GitHub. Started by .github/workflows/retry-release.yml.
#
#   retry-stuck-release.sh <run id>                     rerun until everything is built, or give up
#   retry-stuck-release.sh --check <run id> <attempt>   only say what it would do: retry, stop or done
#
# Needs gh with GH_TOKEN, and GITHUB_REPOSITORY ("owner/name").
set -euo pipefail
# Otherwise a failed request inside $(...) would look like an empty answer.
shopt -s inherit_errexit

MAX_RETRIES=6
WAIT_BEFORE_RETRY=300
POLL_SECONDS=60
# GitHub gives up on a job after 15 minutes in the queue and leaves this message on it.
NO_MACHINE="was not acquired by Runner"

# "done": every job succeeded. "retry": the only problem is jobs that got no machine.
# "stop": a job really failed, or someone cancelled it.
decide() {
  local run="$1" attempt="$2" jobs id name messages result="done"
  jobs="$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$run/attempts/$attempt/jobs?per_page=100" \
    --jq '.jobs[] | select(.conclusion != "success" and .conclusion != "skipped") | "\(.id)\t\(.name)"')"
  while IFS=$'\t' read -r id name; do
    [ -n "$id" ] || continue
    messages="$(gh api "repos/$GITHUB_REPOSITORY/check-runs/$id/annotations" --jq '.[].message')"
    if grep -qF "$NO_MACHINE" <<<"$messages"; then
      echo "No machine: $name" >&2
      result="retry"
    else
      echo "Failed or cancelled: $name" >&2
      echo "stop"
      return
    fi
  done <<<"$jobs"
  echo "$result"
}

run_field() { gh api "repos/$GITHUB_REPOSITORY/actions/runs/$1" --jq "$2"; }

if [ "${1:-}" = "--check" ]; then
  decide "$2" "$3"
  exit 0
fi

run="$1"
attempt="$(run_field "$run" .run_attempt)"
for ((try = 0; ; try++)); do
  decision="$(decide "$run" "$attempt")"
  case "$decision" in
    done)
      echo "Every job succeeded."
      exit 0
      ;;
    stop)
      echo "::error::A release job failed or was cancelled, so nothing is rerun. See run $run."
      exit 1
      ;;
  esac
  if [ "$try" -ge "$MAX_RETRIES" ]; then
    echo "::error::GitHub had no free machine after $MAX_RETRIES reruns. Rerun the failed jobs of run $run later."
    exit 1
  fi

  echo "Rerun $((try + 1)) of $MAX_RETRIES in $((WAIT_BEFORE_RETRY / 60)) minutes."
  sleep "$WAIT_BEFORE_RETRY"
  latest="$(run_field "$run" .run_attempt)"
  if [ "$latest" != "$attempt" ]; then
    echo "Someone already reran it. Following that attempt."
  else
    gh run rerun "$run" --failed --repo "$GITHUB_REPOSITORY"
  fi

  # The new attempt shows up a moment later, so wait for its number as well as its end.
  while :; do
    sleep "$POLL_SECONDS"
    state="$(run_field "$run" '"\(.run_attempt) \(.status)"')" || continue
    [ "${state%% *}" != "$attempt" ] && [ "${state#* }" = "completed" ] && break
  done
  attempt="${state%% *}"
done
