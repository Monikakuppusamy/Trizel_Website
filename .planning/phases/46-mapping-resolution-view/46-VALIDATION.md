---
phase: 46
slug: mapping-resolution-view
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-05-03
mode: reconstructed-from-artifacts
---

# Phase 46 — Validation Strategy

> Reconstructed retrospectively from 9 SUMMARY files + VERIFICATION.md + UAT.md. Validation contract for the mapping/resolution view (`/home/[account]/shipments/unmatched-pos`) covering POOPT-MAP-01..05.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Frameworks** | Vitest 2.1.8 (TS/TSX) + PgTAP (Postgres) |
| **Vitest config** | `apps/web/vitest.config.ts` |
| **PgTAP location** | `apps/web/supabase/tests/*.test.sql` |
| **Quick run command** | `pnpm --filter web test:run mapping-actions po-autocomplete-combobox unmatched-pos-table` |
| **Full Vitest** | `pnpm --filter web test:run` |
| **Full PgTAP** | `pnpm --filter web supabase test db` |
| **Estimated runtime** | Vitest ~3s; PgTAP ~2s per file |

---

## Sampling Rate

- **After every task commit:** Run targeted test for changed file (Vitest watcher disabled in CI)
- **After every plan wave:** Run full Vitest + PgTAP suite
- **Before phase verification:** Both suites must be green
- **Max feedback latency:** ~5s (Vitest), ~2s (PgTAP)

---

## Per-Task Verification Map

| Plan | Requirement | Test Type | File | Automated Command | Status |
|------|-------------|-----------|------|-------------------|--------|
| 46-01 | MAP-04 / MAP-05 (resolve_po_mapping function I-1..I-6) | PgTAP (12 assertions) | `apps/web/supabase/tests/resolve-po-mapping.test.sql` | `pnpm --filter web supabase test db` | ✅ green |
| 46-02 | Migration applied + types regenerated | Manual / infra | — | `grep -c resolve_po_mapping apps/web/lib/database.types.ts` → `1` | ✅ green |
| 46-03 | MAP-03 / MAP-04 / MAP-05 (server action) | Vitest (3 cases: happy / rpc-error / zod-reject) | `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts` | `pnpm --filter web test:run mapping-actions` | ✅ green |
| 46-04 | MAP-01 / MAP-02 / MAP-03 (table component) | Vitest (5 cases) | `apps/web/app/home/[account]/shipments/_components/__tests__/unmatched-pos-table.test.tsx` | `pnpm --filter web test:run unmatched-pos-table` | ✅ green |
| 46-05 | MAP-03 (mappingMode prop, both branches) | Vitest | `apps/web/app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx` | `pnpm --filter web test:run po-autocomplete-combobox` | ✅ green |
| 46-06 | MAP-01 (nav entry) | Manual (grep + UAT-2) | — | `grep -c unmatched-pos apps/web/config/team-account-navigation-enhanced.config.tsx` → `1` | See Manual-Only |
| 46-07 | MAP-04 / MAP-05 (PgTAP regression suite — itself a test artifact) | PgTAP | `apps/web/supabase/tests/resolve-po-mapping.test.sql` | (same as 46-01) | ✅ green |
| 46-08 | RLS gap closure (purchase_orders.view for shipper roles + customer) | PgTAP | `apps/web/supabase/tests/po-shipper-role-rls.test.sql` | `pnpm --filter web supabase test db` | ✅ green |
| 46-09 | MAP-04 (silent empty state in mappingMode) | Vitest (3 new cases, mappingMode-gated) | `apps/web/app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx` | `pnpm --filter web test:run po-autocomplete-combobox` | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure (Vitest + PgTAP) covers all phase requirements. No new framework installation was needed; plan 46-04 widened `vitest.config.ts` `@kit/ui` subpath alias map for component tests.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Shipper-only nav entry "Unmatched POs" appears under Shipments | POOPT-MAP-01 | Nav config is a static TSX export consumed by the app shell — no test harness exists for `team-account-navigation-enhanced.config.tsx`. Verified by `grep -c "unmatched-pos" apps/web/config/team-account-navigation-enhanced.config.tsx` → `1` and UAT Test 2 (PASS). | Sign in as a shipper team account; assert "Unmatched POs" appears in left nav with Link2Off icon directly under "Shipments". Sign in as lsp/customer/vendor/partner; assert it does NOT appear. |
| Direct-URL `/shipments/unmatched-pos` returns 404 for non-shipper accounts | POOPT-MAP-01 (D-10 backstop) | Server-component `notFound()` branch in `unmatched-pos/page.tsx` requires a real Next.js request boundary + Supabase session — not currently exercised by Vitest in this codebase. UAT Test 3 was skipped by user. | While signed in to a non-shipper team account, navigate directly to `/home/<slug>/shipments/unmatched-pos`. Page must return Next.js 404 (notFound), not render the table. |

---

## Validation Sign-Off

- [x] All requirement-bearing plans have automated coverage (Vitest or PgTAP)
- [x] Two MAP-01 surfaces (nav entry + non-shipper backstop) recorded as Manual-Only with clear instructions
- [x] Sampling continuity: no 3 consecutive tasks without automated verify (only nav-config edit lacks one)
- [x] Wave 0 covers all MISSING references (none — existing infra sufficient)
- [x] No watch-mode flags in commands above
- [x] Feedback latency < 10s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-05-03

---

## Validation Audit 2026-05-03

| Metric | Count |
|--------|-------|
| Plans audited | 9 |
| Requirements (POOPT-MAP-01..05) | 5 |
| Fully automated (Vitest + PgTAP) | 3 (MAP-02, MAP-04, MAP-05) |
| Mixed automated + manual-only | 2 (MAP-01, MAP-03 — MAP-03 fully automated; MAP-01 has 2 manual-only items) |
| Gaps escalated to manual-only | 2 (MAP-01 nav config, MAP-01 non-shipper notFound backstop) |
| Test files cataloged | 5 (3 Vitest + 2 PgTAP) |
| UAT actionable tests | 7/7 PASS (1 skipped by user) |
