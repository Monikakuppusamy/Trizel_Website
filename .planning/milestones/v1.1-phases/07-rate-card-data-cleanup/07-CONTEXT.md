# Phase 7: Rate Card Data Cleanup - Context

**Gathered:** 2026-03-04
**Status:** Ready for planning
**Source:** User-provided context (inline)

<domain>
## Phase Boundary

Pure SQL data cleanup on production Supabase (project: fdzlhlgcytfcmgyelgme). No code changes, no migrations, no new files. All SQL runs via Supabase Dashboard > SQL Editor.

Goal: Remove duplicate and outlier rate cards so Rate Comparison shows exactly 1 clean card per LSP per lane.

</domain>

<decisions>
## Implementation Decisions

### Delete Targets (Locked)
- **SEKO001_2025-01-01** — old outlier (AUD 2,228 vs current SEKO_2026-02-01 at AUD 5,894) distorting Avg. Savings to 96%
- **DSV "Rate Card"** — rejected version causing 4x duplicate rows in Rate Comparison
- **NA_2026-02-01 from CIMC** — rejected version

### Process (Locked)
- Take a Supabase snapshot before starting any deletes
- Run audit query first to confirm IDs before any deletes
- Delete child records first (rate_card_lanes, rate_card_charges) due to FK constraints
- Delete rate_cards using transactions, verify row counts before committing

### Execution Environment (Locked)
- All SQL runs via Supabase Dashboard > SQL Editor
- No migrations, no code files
- Production Supabase project: fdzlhlgcytfcmgyelgme

### Claude's Discretion
- Exact SQL query structure for audit and delete operations
- Whether to use DO $$ blocks or plain transactions
- Ordering of delete operations within each target

</decisions>

<specifics>
## Specific Ideas

- SEKO001_2025-01-01 distorts Avg. Savings to 96% — this is the primary UX impact
- DSV "Rate Card" causes 4x duplicate rows visible in Rate Comparison UI
- FK constraint order: rate_card_charges -> rate_card_lanes -> rate_cards
- Verify row counts in each transaction before committing

</specifics>

<deferred>
## Deferred Ideas

None — phase scope is fully defined by the 3 delete targets.

</deferred>

---

*Phase: 07-rate-card-data-cleanup*
*Context gathered: 2026-03-04 via user-provided context*
