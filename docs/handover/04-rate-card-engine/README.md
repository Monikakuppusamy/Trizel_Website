# 04 - Rate Card Engine

The Rate Card Engine is the most critical subsystem in the Trizel platform. It defines how logistics pricing is structured, uploaded, validated against invoices, versioned over time, compared across vendors, and approved through multi-step workflows.

## Documents in This Section

| Document | Description |
|----------|-------------|
| [01-rate-card-structure.md](./01-rate-card-structure.md) | Data model, table relationships, charge segments, service scopes, and reference data |
| [02-rate-card-creation.md](./02-rate-card-creation.md) | Creation paths (manual UI, CSV upload, LSP upload, partner), step-by-step flows, key files |
| [03-validation-engine.md](./03-validation-engine.md) | Invoice-to-rate-card validation service (1600+ lines), lane precedence, tolerance system, caching |
| [04-versioning-system.md](./04-versioning-system.md) | Version creation, parent-child relationships, `is_latest_version` tracking, lane pair dating |
| [05-comparison-system.md](./05-comparison-system.md) | Cross-vendor rate comparison for shippers, lane grouping, multi-currency handling |
| [06-approval-and-assignment.md](./06-approval-and-assignment.md) | Sequential multi-approver workflow, customer assignment, post-approval invoice re-queuing |

## Key File Locations

### Database Schema

- Core tables (rate_cards, lane_pairs, carriers, etc.): `apps/web/supabase/schemas/50-inaudit-core.sql` and `52-inaudit-core-fixed.sql`
- Redesigned lane pairs + charges: `apps/web/supabase/migrations/20250619120000_rate_card_schema_redesign.sql`
- Charge codes master data: `apps/web/supabase/migrations/20250617120006_charge_codes_schema.sql`
- Approval workflow: `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql`
- Customer assignments: `apps/web/supabase/migrations/20250714000000_consolidated_lsp_account_management.sql`
- Versioning function: `apps/web/supabase/migrations/20250728231418_fix_rate_card_version_charge_columns.sql`

### Application Code

- **Components** (80+ files): `apps/web/app/home/[account]/rate-cards/_components/`
- **Server actions**: `apps/web/app/home/[account]/rate-cards/_lib/server/`
- **Validation engine**: `packages/features/team-accounts/src/server/services/rate-validation.service.ts`
- **Lane precedence**: `packages/features/team-accounts/src/server/services/lane-precedence.service.ts`
- **Tolerance utils**: `packages/features/team-accounts/src/server/services/tolerance.utils.ts`
- **Partner rate cards**: `apps/web/app/home/[account]/partners/rate-cards/`

## Architecture Overview

```
Shipper Account                    LSP/Vendor Account
     |                                    |
     |  assigns rate cards to customers   |
     |<-----------------------------------|
     |                                    |
     |  uploads rate card (CSV/UI)        |
     |                  ----------------->|
     |                                    |
     |  submits for approval              |
     |<-----------------------------------|
     |                                    |
     |  approvers review sequentially     |
     |  (approve/reject)                  |
     |                                    |
     |  on approval:                      |
     |    - assign to customers           |
     |    - re-queue pending invoices     |
     |                                    |
     |  invoice arrives                   |
     |  validation engine:                |
     |    1. extract line items           |
     |    2. translate charge codes       |
     |    3. select lane by precedence    |
     |    4. compare amounts (tolerance)  |
     |    5. flag discrepancies           |
```

## Quick Reference: Charge Segments

| Segment | Meaning | Examples |
|---------|---------|---------|
| ORG | Origin charges | Terminal handling origin, inland transport pickup |
| PTP | Port-to-Port / Freight | Ocean freight, BAF, CAF, PSS |
| DEST | Destination charges | Terminal handling destination, delivery, customs |
| MGMT | Management fees | Documentation, admin fees, insurance |
