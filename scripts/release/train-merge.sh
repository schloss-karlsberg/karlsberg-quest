#!/usr/bin/env bash
# Merge one reviewed pull request into a train branch with a message release-please can read
# (CONTRIBUTING.md "How a pull request merges", docs/RELEASE.md §0b "Trains and release-please").
#
#   scripts/release/train-merge.sh <pr-number> [<head-sha>]
#   scripts/release/train-merge.sh <pr-number> [<head-sha>] --print   # print the message only
#
# Run it on the train branch (integrate/<name>), which must contain the latest release tag.
# The merge commit gets:
#   subject  <PR title> (#N)        the PR title is a Conventional Commit (pr-lint checks it)
#   body     Merge pull request #N from schloss-karlsberg/<branch>
#            one nested-commit block per feat/fix/perf/docs commit of the PR that is older than
#            the latest release commit.
# Why: release-please walks main's history newest first by commit date and stops at the release
# commit. A PR commit dated before the last release is never read, even though it is not part of
# that release. The nested blocks put those commits back into the changelog, once each; commits
# newer than the release are read on their own and are not repeated here.
set -euo pipefail

usage="usage: train-merge.sh <pr-number> [<head-sha>] [--print]"
pr="" arg="" print_only=false
for a in "$@"; do
  case "$a" in
    --print) print_only=true ;;
    -*) echo "$usage" >&2; exit 2 ;;
    *) if [ -z "$pr" ]; then pr="$a"; else arg="$a"; fi ;;
  esac
done
[ -n "$pr" ] || { echo "$usage" >&2; exit 2; }

repo="schloss-karlsberg/karlsberg-quest"
title="$(gh pr view "$pr" --repo "$repo" --json title --jq .title)"
branch="$(gh pr view "$pr" --repo "$repo" --json headRefName --jq .headRefName)"
head_oid="$(gh pr view "$pr" --repo "$repo" --json headRefOid --jq .headRefOid)"
head="${arg:-$head_oid}"
git cat-file -e "$head^{commit}" 2>/dev/null || git fetch -q origin "$head"

if ! printf '%s' "$title" | grep -qE '^(feat|fix|perf|refactor|docs|test|build|ci|chore|revert)(\([^)]*\))?!?: '; then
  echo "train-merge: PR #$pr title is not a Conventional Commit: $title" >&2
  exit 1
fi

tag="$(git describe --tags --abbrev=0 --match 'v[0-9]*' HEAD)"
release_ct="$(git log -1 --format=%ct "$tag^{commit}")"

msg="$(mktemp)"
trap 'rm -f "$msg"' EXIT
{
  printf '%s (#%s)\n\nMerge pull request #%s from %s/%s\n' "$title" "$pr" "$pr" "${repo%%/*}" "$branch"
  # Commits this merge brings in (not yet on the train), oldest first, older than the release.
  git log --reverse --no-merges --format='%ct%x09%s' "HEAD..$head" |
    while IFS=$'\t' read -r ct subject; do
      [ "$ct" -lt "$release_ct" ] || continue
      printf '%s' "$subject" | grep -qE '^(feat|fix|perf|docs)(\([^)]*\))?!?: ' || continue
      printf '\nBEGIN_NESTED_COMMIT\n%s\nEND_NESTED_COMMIT\n' "$subject"
    done
} >"$msg"

if $print_only; then
  cat "$msg"
  exit 0
fi
# On a conflict git keeps this message in .git/MERGE_MSG; resolve, then `git commit --no-edit`.
git merge --no-ff -F "$msg" "$head"
