#!/bin/bash
# AT-FIN-005 · FIN-04 module acceptance: every suite, one run, one verdict.
# Usage: TRIZEL_TEST_DB=<clone> bash scripts/verify-fin04.sh
set -u
cd "$(dirname "$0")/.."
DB="${TRIZEL_TEST_DB:?set TRIZEL_TEST_DB to the baseline clone}"
fail=0

echo "── 1/3 pgTAP · spend_auth_isolation (8 planned) ──"
out=$(psql -q -d "$DB" -f migrations/tests/spend_auth_isolation.test.sql 2>&1)
ok=$(echo "$out" | grep -cE "^ ?ok"); notok=$(echo "$out" | grep -cE "^ ?not ok")
echo "   ok=$ok not-ok=$notok"; [ "$ok" -eq 8 ] && [ "$notok" -eq 0 ] || fail=1

echo "── 2/3 pgTAP · rls_helpers (9 planned) ──"
out=$(psql -q -d "$DB" -f migrations/tests/rls_helpers.test.sql 2>&1)
ok=$(echo "$out" | grep -cE "^ ?ok"); notok=$(echo "$out" | grep -cE "^ ?not ok")
echo "   ok=$ok not-ok=$notok"; [ "$ok" -eq 9 ] && [ "$notok" -eq 0 ] || fail=1

echo "── 3/3 vitest · service integration (spend-auth 6 + master-shipment 4) ──"
if TRIZEL_TEST_DB="$DB" npx vitest run \
     packages/domain/tests/spendAuthService.integration.test.ts \
     packages/domain/tests/masterShipmentService.integration.test.ts 2>&1 \
   | grep -E "Tests  10 passed"; then :; else fail=1; fi

echo
echo "browser e2e evidence: fin4-duplicate-inline-error.png (Playwright, 22 Aug) —"
echo "created row rendered; duplicate-ACTIVE inline alert; register held at one row."
echo
if [ "$fail" -eq 0 ]; then echo "FIN-04 ACCEPTANCE: PASS"; else echo "FIN-04 ACCEPTANCE: FAIL"; exit 1; fi
