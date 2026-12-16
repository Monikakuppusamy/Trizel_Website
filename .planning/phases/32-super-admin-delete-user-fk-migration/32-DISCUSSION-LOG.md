# Phase 32: Super Admin Delete User FK Migration - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-18
**Phase:** 32-super-admin-delete-user-fk-migration
**Areas discussed:** Per-column policy lock, NOT NULL columns, Migration shape, Test coverage shape

---

## Per-Column Policy Lock Approach

| Option | Description | Selected |
|--------|-------------|----------|
| Lock all in CONTEXT now | Walk through each of the ~15 columns in this discussion and decide CASCADE/SET NULL. Planner & researcher get a fully resolved table. No ambiguity in PLAN.md, but more discussion turns now. | |
| Heuristic + planner proposes (Recommended) | Agree on a heuristic here ("audit & history → SET NULL; ownership/personal → CASCADE; created_by/updated_by → SET NULL"), and the planner produces a per-column table for user to approve in PLAN.md. Faster discussion, single approval gate. | ✓ |
| Planner decides freely | No heuristic — planner reads the schemas and proposes policies per the data-retention principle in USR-03. User approves in PLAN.md. Fastest, but user is more removed from the call. | |

**User's choice:** Heuristic + planner proposes.
**Notes:** Heuristic codified verbatim in CONTEXT.md D-02. Planner produces per-column table in PLAN.md for single approval gate.

---

## NOT NULL Column Handling

(Columns: `invoice_audit_trail.user_id`, `rate_card_comments.user_id`, `shipment_documents.uploaded_by`, `invoice_discrepancies.user_id`)

| Option | Description | Selected |
|--------|-------------|----------|
| Drop NOT NULL + SET NULL on all four (Recommended) | All four are audit/history columns — preserving the row after user delete is the right semantic. Audit trail integrity wins over identity. UI must already handle absent user identity for these tables (or be made tolerant). | ✓ |
| CASCADE all four | User delete also wipes their audit trail entries, comments, uploaded documents. Simpler — no NOT NULL drop, no UI change. But destroys audit/forensic trail for deleted users. | |
| Mixed per-column | Decide each individually — e.g. invoice_audit_trail SET NULL (audit must outlive user), shipment_documents.uploaded_by CASCADE (document doesn't make sense without uploader), etc. | |

**User's choice:** Drop NOT NULL + SET NULL on all four.
**Notes:** Audit-trail integrity wins. Planner verifies application read paths tolerate NULL on these columns (CONTEXT.md D-04).

---

## Migration Discovery / Shape

| Option | Description | Selected |
|--------|-------------|----------|
| Hand-enumerated ALTER TABLE per column (Recommended) | Explicit ALTER TABLE ... DROP CONSTRAINT / ADD CONSTRAINT for every known column from the debug artifact. Reviewable in diff, easy to map to per-column rationale. Risk: any auth.users FK added since the debug enumeration is missed. | |
| Catalog-driven DO block | DO block that queries pg_constraint for all FKs to auth.users(id) in public.* with NO ACTION/RESTRICT and re-creates them with CASCADE or SET NULL based on a rule. Catches forgotten FKs. Risk: harder to review, harder to record per-column rationale. | |
| Both — hand-enum + catalog assertion | Hand-enumerated ALTER TABLEs (so the diff is reviewable and matches the rationale table), plus a final assertion query inside the migration that fails if any auth.users FK in public.* still has NO ACTION/RESTRICT. Belt-and-suspenders. USR-02 directly satisfied by the assertion. | ✓ |

**User's choice:** Both — hand-enum + catalog assertion.
**Notes:** Assertion query spelled out verbatim in CONTEXT.md D-07. Same query reused as the body of the constraint-assertion PgTAP test (D-08 step 4).

---

## PgTAP Test Coverage Shape

| Option | Description | Selected |
|--------|-------------|----------|
| Class-based — one test per category (Recommended) | One test for SET NULL behavior, one for CASCADE behavior, one happy-path "delete user with rows in every category succeeds". ~3-5 tests total. Covers USR-04 (a)-(d) without N tests for N columns. | |
| Per-column exhaustive | One test per FK column (~15 tests). Highest coverage but lots of boilerplate. | |
| Class-based + assertion query test | Class-based tests plus a single test that runs the pg_constraint assertion query and confirms zero NO ACTION/RESTRICT FKs to auth.users remain. Directly tests USR-02 at the test suite level, not just at migration time. | ✓ |

**User's choice:** Class-based + assertion query test.
**Notes:** Four tests total: CASCADE behavior, SET NULL behavior, happy-path delete-with-all-deps, constraint assertion. Use existing `basejump-supabase_test_helpers` patterns from `admin-account-creation.test.sql` (CONTEXT.md D-08, D-09).

---

## Claude's Discretion

- Migration filename timestamp suffix
- ALTER TABLE grouping (per-table vs per-column statements; both are equivalent post-apply)
- PgTAP plan numbers and intra-file test naming
- Whether the constraint-assertion query lives in a shared helper function or is inlined

## Deferred Ideas

- Soft-delete workflow for auth.users (deleted_at column + views) — future milestone
- Type-to-confirm UX on admin delete — separate UX work
- CI lint check failing on new auth.users FKs lacking explicit ON DELETE — defer until after this ships
- Backfill / cleanup of pre-existing orphan rows — separate quick task if needed
- UI fallback display for SET NULL'd `*_by` columns — planner spot-checks; follow-up quick task only if breakage found
