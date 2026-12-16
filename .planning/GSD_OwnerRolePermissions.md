# GSD — Owner Role Permission Gap Fix

## Problem
Users with `owner` account role cannot change company logo, team name,
or team slug, and cannot delete Purchase Orders — despite having
`settings.manage` and `purchase_orders.manage` seeded. Root cause:
`accounts_self_update` RLS and PO DELETE RLS policies gate on
`primary_owner_user_id` (via `is_account_owner()`) instead of
`has_permission()`.

## Scope
Two P0 fixes only. P1 and P2 items explicitly deferred.

## Changes

### Fix 1 — accounts_self_update RLS (schemas/03-accounts.sql:92-105)
Relax the policy to accept `has_permission('settings.manage')` in
addition to `is_account_owner()`. The `protect_account_fields` trigger
already guards dangerous columns (billing_customer_id etc.), so
expanding this policy is safe.

### Fix 2 — Purchase Orders DELETE RLS (schemas/72-purchase-orders-rls.sql:41-72)
Add `OR has_permission(account_id, 'purchase_orders.manage')` to both
PO DELETE policies, consistent with how invoices_delete and
shipments_delete are structured.

## Out of Scope
- P1: Team account DELETE and ownership transfer (intentional Makerkit defaults)
- P2: redundant is_account_owner OR clauses in 52-inaudit-rls-policies.sql
- P2: role-management-container.tsx isOwner cleanup
- P2: get_account_invoice_team logic bug

## Test Plan
1. Owner-role user can update logo, name, slug in Settings
2. Owner-role user can delete a PO
3. Primary Owner — no regression on either action
4. Member-role user — no capability escalation

## Branch
fix/owner-role-permissions → develop

## Research
.planning/research/owner-vs-primary-owner-capabilities.md