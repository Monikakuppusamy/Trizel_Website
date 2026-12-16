#!/bin/bash
# Start Supabase with Edge Function environment variables.
#
# AT-WEBQ-003 / BLK-06.
#
# This script used to carry a LIVE Google Gemini API key as a literal:
#
#   export NEXT_GEMINI_API_KEY="AIza..."
#
# SVaaN redacted it from its working copies on 22 Aug 2026 (T-0223), and the
# redaction is what this repository's first commit already contained, so the
# key is NOT in this repository's history (verified 23 Aug 2026: a scan of all
# 11 commits with scripts/scan-secrets.sh --history finds no AIza value). It IS
# still in Malvin's upstream history, and a key in a git history is a live key
# until it is rotated.
#
#   >>> ROTATE IT AT GOOGLE. Deleting the line revokes nothing. <<<
#   Founder action, still owed. See SECRETS.md.
#
# The script no longer holds a value of any kind. It reads the key from the
# environment, or from supabase/.env.local, which .gitignore excludes.

set -euo pipefail

cd "$(dirname "$0")"

ENV_FILE="supabase/.env.local"

if [ -z "${NEXT_GEMINI_API_KEY:-}" ] && [ -f "$ENV_FILE" ]; then
  # shellcheck disable=SC1090
  set -a
  . "$ENV_FILE"
  set +a
fi

if [ -z "${NEXT_GEMINI_API_KEY:-}" ]; then
  cat >&2 <<'MSG'
NEXT_GEMINI_API_KEY is not set.

Put it in apps/web/supabase/.env.local (gitignored):

    NEXT_GEMINI_API_KEY=<your own key>

or export it in your shell before running this script. Do not paste a key into
this file: it is tracked, and the last key that lived here is still awaiting
rotation because it reached a git history.
MSG
  exit 1
fi

export NEXT_GEMINI_API_KEY

echo "Starting Supabase with environment variables..."
pnpm supabase start

echo ""
echo "Environment variables set for Edge Functions:"
echo "  NEXT_GEMINI_API_KEY: set (${#NEXT_GEMINI_API_KEY} characters, value not printed)"
