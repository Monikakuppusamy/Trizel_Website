#!/usr/bin/env bash
#
# Generate categorised release notes for a commit range.
#
#   Usage: release-notes.sh <from-ref> [<to-ref>]
#
# Notes are built from the PR merge commits contained in the range, which for a
# release means the range `<previous tag>..<commit on main>`. Because the range
# is measured on `main`, the output only ever describes what actually reached
# production — work still sitting on `develop` or `qa` is excluded automatically.
#
# Categories come from the conventional-commit type in the PR title when there
# is one (`fix(rate-cards): ...`), otherwise from the source branch prefix
# (feature/, fix/, perf/, ...). Either way no PR labelling discipline is
# required. Titles come from the GitHub API when a token is available, falling
# back to the merge commit body — GitHub truncates long titles there.
#
# Promotion PRs (develop -> qa -> main) are skipped: they are plumbing, and the
# feature merges they carry are already listed individually.

set -euo pipefail

FROM="${1:-}"
TO="${2:-HEAD}"
REPO="${GITHUB_REPOSITORY:-}"

if [ -n "$FROM" ]; then
  RANGE="${FROM}..${TO}"
else
  RANGE="$TO"
fi

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

# Category order in the rendered output.
CATEGORIES=(
  "Features"
  "Fixes"
  "Performance"
  "Improvements"
  "Database"
  "Documentation"
  "Maintenance"
  "Other Changes"
)

categorise() {
  case "$1" in
    feature | feat) echo "Features" ;;
    fix | hotfix | bugfix) echo "Fixes" ;;
    perf | performance) echo "Performance" ;;
    enhance | enhancement | refactor) echo "Improvements" ;;
    db | database | migration) echo "Database" ;;
    docs | doc) echo "Documentation" ;;
    chore | ci | build | deps | test) echo "Maintenance" ;;
    *) echo "Other Changes" ;;
  esac
}

pr_link() {
  local pr="$1"

  if [ -n "$REPO" ]; then
    echo "([#${pr}](https://github.com/${REPO}/pull/${pr}))"
  else
    echo "(#${pr})"
  fi
}

# Humanise a branch name as a last-resort title: "rate-card-expiry" -> "Rate card expiry"
humanise() {
  local text="${1//-/ }"
  text="${text//_/ }"
  echo "$(tr '[:lower:]' '[:upper:]' <<<"${text:0:1}")${text:1}"
}

have_api=false

if [ -n "$REPO" ] && [ -n "${GH_TOKEN:-${GITHUB_TOKEN:-}}" ] && command -v gh >/dev/null 2>&1; then
  have_api=true
fi

found_any=false

# One `git log` pass for the whole range: sha, subject and body per record.
# Fields are separated by US (0x1f) and records by RS (0x1e), neither of which
# occurs in commit text.
while IFS= read -r -d $'\x1e' record; do
  record="${record#$'\n'}"
  [ -n "$record" ] || continue

  sha="${record%%$'\x1f'*}"
  rest="${record#*$'\x1f'}"
  subject="${rest%%$'\x1f'*}"
  body="${rest#*$'\x1f'}"

  if [[ ! "$subject" =~ ^Merge\ pull\ request\ #([0-9]+)\ from\ [^/]+/(.+)$ ]]; then
    continue
  fi

  pr="${BASH_REMATCH[1]}"
  branch="${BASH_REMATCH[2]}"

  # Skip promotion PRs — develop -> qa -> main carry work already listed below.
  case "$branch" in
    develop | qa | main | release/*) continue ;;
  esac

  # GitHub puts the PR title on the first non-blank line of the merge body,
  # but truncates it there, so prefer the API when we have a token.
  title=""

  # `gh api` prints its error body (e.g. a 403 JSON blob) on stdout, so the exit
  # code must be tested rather than the output captured blindly — otherwise the
  # error text ends up rendered as the release note. Anything that fails, comes
  # back empty, or does not look like a title is discarded so the merge-commit
  # fallback below takes over.
  if [ "$have_api" = true ]; then
    if api_title="$(gh api "repos/${REPO}/pulls/${pr}" --jq .title 2>/dev/null)"; then
      case "$api_title" in
        '' | 'null' | '{'* | '['*) ;;
        *) title="$api_title" ;;
      esac
    fi
  fi

  if [ -z "$title" ]; then
    while IFS= read -r line; do
      [[ "$line" =~ ^[[:space:]]*$ ]] && continue
      title="$line"
      break
    done <<<"$body"
  fi

  if [ -z "$title" ]; then
    title="$(humanise "${branch#*/}")"
  fi

  # A conventional-commit type in the title beats the branch prefix: a
  # `perf(...)` change raised from an `enhance/` branch is a performance change.
  shopt -s nocasematch

  if [[ "$title" =~ ^(feat|feature|fix|hotfix|bugfix|perf|performance|refactor|enhance|enhancement|docs|doc|chore|ci|build|deps|test|db|database|migration)(\(([^\)]*)\))?!?:[[:space:]]*(.*)$ ]]; then
    category="$(categorise "$(tr '[:upper:]' '[:lower:]' <<<"${BASH_REMATCH[1]}")")"
    scope="${BASH_REMATCH[3]}"
    summary="${BASH_REMATCH[4]}"

    # Drop the now-redundant type ("fix:") but keep the scope, which reads well
    # under a category heading.
    if [ -n "$scope" ]; then
      title="**${scope}:** ${summary}"
    else
      title="$summary"
    fi
  else
    category="$(categorise "${branch%%/*}")"
  fi

  shopt -u nocasematch

  echo "- ${title} $(pr_link "$pr")" >>"${WORK_DIR}/${category}"
  found_any=true
done < <(git log --merges --format="%H%x1f%s%x1f%b%x1e" "$RANGE")

# Fall back to plain commits when a range contains no PR merges at all (for
# example a hotfix pushed straight to a branch).
if [ "$found_any" = false ]; then
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    echo "- ${line}" >>"${WORK_DIR}/Other Changes"
    found_any=true
  done < <(git log --no-merges --format='%s' "$RANGE")
fi

if [ "$found_any" = false ]; then
  echo "_No changes recorded for this release._"
  exit 0
fi

first=true

for category in "${CATEGORIES[@]}"; do
  file="${WORK_DIR}/${category}"
  [ -s "$file" ] || continue

  if [ "$first" = false ]; then
    echo ""
  fi

  first=false

  echo "### ${category}"
  echo ""
  cat "$file"
done

if [ -n "$FROM" ] && [ -n "$REPO" ]; then
  echo ""
  echo "**Full diff:** [\`${FROM}...${TO}\`](https://github.com/${REPO}/compare/${FROM}...${TO})"
fi
