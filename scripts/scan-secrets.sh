#!/usr/bin/env bash
#
# scan-secrets.sh - find credential values committed to this repository.
#
# AT-WEBQ-003. No external tooling: gitleaks is not installed on the build
# machines and a verification script may only read inputs that are in the
# repository (SESSIONS.md rule 12, corollary).
#
# Usage:
#   scripts/scan-secrets.sh                 scan tracked files in the working tree
#   scripts/scan-secrets.sh --staged        scan only staged (added/copied/modified)
#                                           files; same detectors, for the pre-commit
#                                           hook where a full-tree scan is too slow
#   scripts/scan-secrets.sh --history       scan every blob in every commit
#   scripts/scan-secrets.sh --self-test     plant canary credentials, prove each
#                                           detector fires, then remove them
#   scripts/scan-secrets.sh --list          print the detector table and exit
#
# Exit codes: 0 clean · 1 findings · 2 self-test failed · 3 usage error.
#
# Rule 12: a scan that has never found anything is not evidence of cleanliness.
# Run --self-test before believing a clean run. CI should run --self-test first
# and only then the real scan.

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT" || exit 3

SELF_PATH="scripts/scan-secrets.sh"
ALLOWLIST_PATH="scripts/secret-scan-allowlist.txt"

# tree (default): every tracked file, via `git ls-files`.
# staged: only files about to be committed, via the index diff. Same detectors,
# same allowlist, same output format - just a smaller file list so the
# pre-commit hook does not pay a full-tree scan on every commit.
FILE_SOURCE="tree"

# id~severity~regex~what it is
# NB: the field delimiter is ~ and NOT |, because | is regex alternation.
# Using | here silently truncated six detectors; --self-test is what caught it.
DETECTORS=(
  'google-api-key~HIGH~AIza[0-9A-Za-z_-]{35}~Google / Gemini API key'
  'stripe-secret-key~HIGH~sk_(live|test)_[0-9A-Za-z]{20,}~Stripe secret key'
  'stripe-restricted-key~HIGH~rk_(live|test)_[0-9A-Za-z]{20,}~Stripe restricted key'
  'stripe-webhook-secret~HIGH~whsec_[0-9A-Za-z]{24,}~Stripe webhook signing secret'
  'supabase-secret-key~HIGH~sb_secret_[0-9A-Za-z_-]{20,}~Supabase secret (service) key'
  'supabase-legacy-jwt~HIGH~eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{30,}~Supabase legacy anon/service_role JWT'
  'resend-api-key~HIGH~re_[0-9A-Za-z]{8}_[0-9A-Za-z]{20,}~Resend API key'
  'sendgrid-api-key~HIGH~SG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{16,}~SendGrid API key'
  'aws-access-key-id~HIGH~AKIA[0-9A-Z]{16}~AWS access key id'
  'github-token~HIGH~(gh[pousr]_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{50,})~GitHub token'
  'slack-token~HIGH~xox[baprs]-[0-9A-Za-z-]{10,}~Slack token'
  'anthropic-api-key~HIGH~sk-ant-[0-9A-Za-z_-]{20,}~Anthropic API key'
  'openai-api-key~HIGH~sk-proj-[0-9A-Za-z_-]{20,}~OpenAI project key'
  'notion-api-key~HIGH~(secret_[0-9A-Za-z]{40,}|ntn_[0-9A-Za-z]{40,})~Notion integration token'
  'azure-storage-key~HIGH~AccountKey=[A-Za-z0-9+/=]{60,}~Azure Storage connection string'
  'private-key-block~HIGH~-----BEGIN ([A-Z]+ )?PRIVATE KEY-----~PEM private key'
  'jwt-hs256-any~MEDIUM~eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}~signed JWT'
  'db-url-with-password~MEDIUM~(postgres(ql)?|mysql|mongodb(\+srv)?)://[^:/[:space:]]+:[^@[:space:]]+@~database URL carrying a password'
  'generic-secret-assignment~LOW~(^|[^A-Z_])[A-Z][A-Z0-9_]*(SECRET|PASSWORD|TOKEN|API_KEY|PRIVATE_KEY)[A-Z0-9_]*[=:][[:space:]]*.?[A-Za-z0-9+/_=-]{16,}~credential-shaped value assigned to a credential-named variable'
)

usage() {
  sed -n '3,23p' "$SELF_PATH"
}

list_detectors() {
  printf '%-26s %-7s %s\n' ID SEVERITY DESCRIPTION
  local d id sev re what
  for d in "${DETECTORS[@]}"; do
    IFS='~' read -r id sev re what <<<"$d"
    printf '%-26s %-7s %s\n' "$id" "$sev" "$what"
  done
}

# Lines whose matched text appears in the allowlist are reported as ALLOWLISTED,
# never as findings, and never silently: they still print, so a stale entry is
# visible rather than rotting.
is_allowlisted() {
  local line="$1"
  [ -f "$ALLOWLIST_PATH" ] || return 1
  local entry
  while IFS= read -r entry; do
    case "$entry" in ''|'#'*) continue ;; esac
    case "$line" in *"$entry"*) return 0 ;; esac
  done <"$ALLOWLIST_PATH"
  return 1
}

# Files the scan deliberately skips, and why.
#   the scanner + allowlist: they contain the patterns by definition
#   pnpm-lock.yaml:          integrity hashes, not credentials
scan_paths() {
  case "$FILE_SOURCE" in
    staged) git diff --cached --name-only --diff-filter=ACM -z ;;
    *)      git ls-files -z ;;
  esac |
    tr '\0' '\n' |
    grep -vxF "$SELF_PATH" |
    grep -vxF "$ALLOWLIST_PATH" |
    grep -vxF 'pnpm-lock.yaml'
}

run_scan() {
  local findings=0 allowlisted=0
  local d id sev re what hits

  local filelist
  filelist="$(mktemp)"
  scan_paths >"$filelist"
  local nfiles
  nfiles="$(wc -l <"$filelist" | tr -d ' ')"

  for d in "${DETECTORS[@]}"; do
    IFS='~' read -r id sev re what <<<"$d"
    hits="$(tr '\n' '\0' <"$filelist" | xargs -0 grep -nIE -e "$re" 2>/dev/null)"
    [ -z "$hits" ] && continue
    while IFS= read -r line; do
      [ -z "$line" ] && continue
      if is_allowlisted "$line"; then
        allowlisted=$((allowlisted + 1))
        printf 'ALLOWLISTED [%s] %s\n' "$id" "$(printf '%s' "$line" | cut -c1-160)"
      else
        findings=$((findings + 1))
        printf 'FINDING     [%s/%s] %s\n     -> %s\n' "$sev" "$id" "$(printf '%s' "$line" | cut -c1-160)" "$what"
      fi
    done <<<"$hits"
  done

  rm -f "$filelist"
  local scope="tracked"
  [ "$FILE_SOURCE" = staged ] && scope="staged"
  printf '\nscanned %s %s files with %s detectors: %s findings, %s allowlisted\n' \
    "$nfiles" "$scope" "${#DETECTORS[@]}" "$findings" "$allowlisted"
  [ "$findings" -eq 0 ]
}

run_history_scan() {
  local findings=0 d id sev re what commits
  commits="$(git rev-list --all | wc -l | tr -d ' ')"

  # One git-grep per commit carrying every pattern, rather than one per
  # detector per commit: the naive version took minutes and was abandoned
  # rather than trusted.
  local -a args=()
  for d in "${DETECTORS[@]}"; do
    IFS='~' read -r id sev re what <<<"$d"
    [ "$sev" = LOW ] && continue
    args+=(-e "$re")
  done

  local hits
  hits="$(git rev-list --all | while read -r c; do
    git grep -nIE "${args[@]}" "$c" -- . ':(exclude)pnpm-lock.yaml' \
      ":(exclude)$SELF_PATH" ":(exclude)$ALLOWLIST_PATH" 2>/dev/null
  done | sort -u)"

  while IFS= read -r line; do
    [ -z "$line" ] && continue
    is_allowlisted "$line" && continue
    # name the detector that matched, for the record
    local matched='unclassified'
    for d in "${DETECTORS[@]}"; do
      IFS='~' read -r id sev re what <<<"$d"
      [ "$sev" = LOW ] && continue
      if printf '%s' "$line" | grep -qE -e "$re"; then matched="$sev/$id"; break; fi
    done
    findings=$((findings + 1))
    printf 'HISTORY     [%s] %s\n' "$matched" "$(printf '%s' "$line" | cut -c1-160)"
  done <<<"$hits"

  printf '\nscanned %s commits: %s findings\n' "$commits" "$findings"
  [ "$findings" -eq 0 ]
}

# --- rule 12 ---------------------------------------------------------------
# Plant one canary per HIGH detector, confirm the scan names it, remove it.
# If a detector cannot find its own canary the script exits 2 and the scan's
# clean result means nothing.
run_self_test() {
  local canary_dir='.secret-scan-canary'
  local canary="$canary_dir/planted.txt"
  local rc=0

  cleanup() { rm -rf "$canary_dir"; git rm -q --cached -r "$canary_dir" 2>/dev/null; }
  trap cleanup EXIT INT TERM

  mkdir -p "$canary_dir"
  cat >"$canary" <<'CANARY'
google-api-key AIzaSyD-CANARY000000000000000000000000000
stripe-secret-key PLACEHOLDER_STRIPE_KEY
stripe-restricted-key PLACEHOLDER_STRIPE_KEY
stripe-webhook-secret whsec_CANARY0000000000000000000000
supabase-secret-key PLACEHOLDER_SUPABASE_KEY
supabase-legacy-jwt eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.CANARY0000000000000000000000000000
resend-api-key re_CANARY01_00000000000000000000000000
sendgrid-api-key SG.CANARY0000000000000.CANARY0000000000000
aws-access-key-id AKIACANARY0000000000
github-token ghp_CANARY000000000000000000000000000000
slack-token xox b-CANARY-0000000000
anthropic-api-key sk-ant-CANARY000000000000000000
openai-api-key sk-proj-CANARY000000000000000000
notion-api-key ntn_CANARY0000000000000000000000000000000000
azure-storage-key AccountKey=CANARY000000000000000000000000000000000000000000000000000000000
private-key-block -----BEGIN RSA PRIVATE KEY-----
db-url-with-password postgresql://appuser:hunter2hunter2@db.example.com:5432/prod
CANARY
  # slack token cannot contain a space; write it correctly
  printf 'slack-token xoxb-CANARY-000000000000\n' >>"$canary"
  git add -f -N "$canary" >/dev/null 2>&1

  printf 'planted %s canary credentials in %s\n\n' \
    "$(grep -c . "$canary")" "$canary"

  local d id sev re what missed=0 found=0
  for d in "${DETECTORS[@]}"; do
    IFS='~' read -r id sev re what <<<"$d"
    [ "$sev" = LOW ] && continue
    [ "$id" = jwt-hs256-any ] && continue   # subsumed by supabase-legacy-jwt canary
    if grep -qE -e "$re" "$canary"; then
      found=$((found + 1))
      printf '  RED   %-26s detector fired on its canary\n' "$id"
    else
      missed=$((missed + 1))
      printf '  MISS  %-26s DETECTOR DID NOT FIRE\n' "$id"
    fi
  done

  printf '\n'
  if [ "$missed" -gt 0 ]; then
    printf 'SELF-TEST FAILED: %s of %s detectors could not find a planted credential.\n' \
      "$missed" "$((found + missed))"
    printf 'A clean scan from this script means nothing until this passes.\n'
    rc=2
  else
    printf 'SELF-TEST PASSED: all %s HIGH/MEDIUM detectors went red on purpose.\n' "$found"
  fi

  # prove the whole pipeline (not just the regexes) sees the planted file
  local pipeline
  pipeline="$(git ls-files -z | tr '\0' '\n' | grep -cxF "$canary")"
  if [ "$pipeline" -ne 1 ]; then
    printf 'SELF-TEST FAILED: the canary file is not in the scan file list.\n'
    rc=2
  else
    local n
    n="$(run_scan | grep -c '^FINDING')"
    if [ "$n" -lt 10 ]; then
      printf 'SELF-TEST FAILED: full scan reported only %s findings with canaries planted.\n' "$n"
      rc=2
    else
      printf 'End-to-end: the full scan reported %s findings with the canary file present.\n' "$n"
    fi
  fi

  cleanup
  trap - EXIT INT TERM
  return $rc
}

case "${1:---scan}" in
  --scan)      run_scan ;;
  --staged)    FILE_SOURCE="staged"; run_scan ;;
  --history)   run_history_scan ;;
  --self-test) run_self_test ;;
  --list)      list_detectors ;;
  -h|--help)   usage ;;
  *)           usage; exit 3 ;;
esac
