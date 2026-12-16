# Deferred Items - Phase 06

## Pre-existing Type Errors

**Found during:** 06-01 Task 2 (typecheck)
**Package:** `@kit/team-accounts`
**File:** `src/server/services/rate-validation.service.ts`

Errors:
1. `exchange_rate` property missing on `ExtractedLineItem` type (lines 333-334)
2. `vendor_tolerance_overrides` table not in generated types (line 1808)
3. `tolerance_percent`, `tolerance_fixed`, `tolerance_strategy` properties missing (lines 1821-1823)

These errors exist on the branch before any Phase 06 changes. Not caused by master_bills schema.

## Pre-existing Migration Issue

**Found during:** 06-01 Task 2 (migration apply)
**Migration:** `20260226120000_seed_shipment_permissions_to_roles.sql`

This migration fails with "invalid input value for enum app_permissions: shipments.view". The shipment tracking schema tables were not present in the local DB despite migrations being recorded as applied. Root cause: DB state inconsistency (schema files loaded via config.toml `schema_paths` at `supabase start`, but tables were missing).

Workaround applied: manually executed schema SQL files 63-65 and marked blocking migration as applied.
