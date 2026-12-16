# Phase 30: Owner Role RLS Alignment - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-11
**Phase:** 030-owner-role-rls-alignment
**Areas discussed:** Migration packaging, Schema-first vs migration-only, Verification approach, Protect-trigger test coverage

---

## Migration Packaging

| Option | Description | Selected |
|--------|-------------|----------|
| Single migration (Recommended) | One migration file covering both DROP/CREATE POLICY pairs. ~30 lines total. Both fixes share same root cause, same PR, intended to be atomic. | ✓ |
| Two separate migrations | One migration per schema file. Granular revert, 1:1 requirement mapping, cleaner git log. | |

**User's choice:** Single migration
**Notes:** None — user selected recommended option without additional discussion.

---

## Schema-first vs Migration-only

| Option | Description | Selected |
|--------|-------------|----------|
| Schema-first + hand-written migration (Recommended) | Edit schemas/ first so snapshot stays authoritative, then hand-write DROP/CREATE migration. Skip supabase:db:diff (flaky for RLS changes). | ✓ |
| Schema edit + supabase:db:diff | Edit schemas/ then auto-generate migration via diff tool. Tool-native but risky for policy-only changes. | |
| Migration-only, no schema edit | Write migration directly. Fast but risks schema drift. | |

**User's choice:** Schema-first + hand-written migration
**Notes:** None — user selected recommended option.

---

## Verification Approach

| Option | Description | Selected |
|--------|-------------|----------|
| pgTAP + manual UI UAT (Recommended) | New owner-role-rls.test.sql with 6+ assertions covering all 4 success criteria, plus manual UI verification in dev env. Belt-and-suspenders. | ✓ |
| pgTAP only | Database-level assertions only. No manual UI verification. | |
| Manual UI UAT only | Click-through testing with different users. No automated tests. | |
| SQL assertion script (no pgTAP) | One-off SQL script with RAISE NOTICE pass/fail. Not reusable. | |

**User's choice:** pgTAP + manual UI UAT
**Notes:** None — user selected recommended option.

---

## Protect-trigger Test Coverage

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, add explicit assertions (Recommended) | 4 assertions proving kit.protect_account_fields() blocks owner-role user from modifying sensitive columns. ~15 extra lines. | ✓ |
| No, rely on existing trigger coverage | Trust existing team-accounts.test.sql coverage. Keep new test focused on RLS only. | |

**User's choice:** Yes, add explicit assertions
**Notes:** None — user selected recommended option.

---

## Claude's Discretion

- Exact pgTAP test fixture setup (user count, team naming, role assignment)
- pgTAP plan item count and assertion grouping
- Migration SQL formatting and inline comments

## Deferred Ideas

None — discussion stayed within phase scope.
