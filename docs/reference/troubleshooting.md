# Troubleshooting

Common symptoms and their causes/fixes, drawn from the known behaviours and tech debt across the
platform. Most "it's not working" reports trace to one of these.

**Last reviewed:** 2026-07-23

---

## Rate cards

**Rate comparison returns empty (especially with 4+ cards).**
Known performance limitation — comparison across 4+ large cards can time out (~10s → silent empty) in
production; it's reliable for 2–3 cards. See [Rate cards §6](../business/02-rate-cards.md#6-comparison-cross-vendor-for-shippers).

**A vendor gets "access denied" on a rate card.**
Historically a missing vendor path in the RLS/`getRateCardById` logic (patched several times). Confirm the
vendor has an active `vendor_relationships` row and the card's `vendor_account_id` matches.

**Rate-card upload silently drops / stores nothing.**
Usually the `vendor_relationship` gate: if `enableSelfLspCreation` is off and the LSP is still
`pending_approval`, uploads fall into the `lsp-upload` sentinel path and store with
`vendor_relationship_id = NULL` (hidden by the vendor list view). See the flag notes in
[`feature-flags.config.ts`](../../apps/web/config/feature-flags.config.ts).

**Editing an approved rate card is blocked.**
By design — approved cards with assignments require **versioning**, not in-place edits.
See [Rate cards §5](../business/02-rate-cards.md#5-versioning--temporal-validity).

---

## Invoices

**Invoice stuck in `pending_rate_card`.**
There is no approved rate card for that vendor + invoice date. It auto-releases when a matching card is
approved (the approval re-queues it). See [Invoice audit §3](../business/03-invoice-audit.md#3-invoice-lifecycle--states).

**Invoice stuck in `received` / `processing` and never validates.**
Extraction is a background job — check the `process-pending-invoices` / `process-emails` path ran.
Also note the flagged gap: `get_pending_validations` may not include the `extracted` status after Plan
50-18, so extracted invoices may only validate via the on-extraction path or user-triggered
re-validation. See [Invoice audit §9](../business/03-invoice-audit.md#9-rules--gotchas).

**A charge shows as an unapproved/unexpected discrepancy.**
The vendor's charge code isn't mapped to a canonical code. Add a `vendor_charge_code_mappings` entry.
See [Charge codes §3](../business/06-charge-codes-templates-tax.md#3-vendor-charge-code-mappings).

**Email invoices aren't being ingested.**
Check: (1) the address is `invoices+<slug>@<domain>`; (2) the deploy's
`NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` matches the recipient host (Resend fans events to all envs; each drops
mail not addressed to its own domain); (3) the Svix signature verifies. See
[Invoice audit §4](../business/03-invoice-audit.md#4-how-invoices-enter-the-system).

---

## Shipments & POs

**A shipment is late but the hierarchy view / MBL detail / export doesn't flag it at-risk.**
Known divergence: the list & KPIs compute at-risk **live**, but the hierarchy view, MBL detail, and
exports still read the **frozen `is_at_risk` column**. See
[Shipments §5](../business/04-shipments-po.md#5-at-risk--how-it-works-important).

**Unmatched shipments don't appear in the main shipment list.**
By design — `hideUnmatchedPoShipments` (default on) hides them from the main list; they show on the
Unmatched POs page. See [Shipments §7](../business/04-shipments-po.md#7-po--shipment-linking).

**Shipment email import does nothing.**
`enableShipmentEmailIngestion` is off by default — the cron no-ops when disabled.

**A PO re-upload didn't remove old line items.**
By design — re-upload is an **additive merge** (skip-if-exists on `lovisa_item_no`); it never deletes.

---

## Exchange rates / currency

**FX rates look stale or default to 1:1.**
The `refresh-exchange-rates` cron is **not registered in `vercel.json`**, so the cache is populated lazily
on first miss rather than proactively. A missing rate falls back to the sentinel `1.0` (skipped by
`fillMissingBaseCurrencyAmounts`). See [API reference §4](../application/02-api-reference.md#4-exchange-rate--currency-subsystem-cross-cutting).

---

## Permissions / access

**"You do not have permission" on a feature that should work for a role.**
The role→permission grant may be missing from `role_permissions` (several features shipped the enum value
before seeding the grants — shipments and POs both had this). Check the seed migrations and the
[RBAC matrix](../business/01-accounts-rbac.md#5-who-can-do-what-role--capability-matrix). Note the flagged
gap: shipper sub-roles were granted `shipments.create/track` but not `shipments.view/manage/admin`.

**Admin pages 404 for a super admin.**
Super-admin requires **MFA (AAL2)** *and* the `app_metadata.role = 'super-admin'` claim — a role claim on
a non-MFA session fails `is_super_admin()`. See [Admin §1](../business/07-admin-master-data.md#1-who-is-a-super-admin-access-control).

---

## Database / build

**Type errors after a schema change.**
Regenerate types: `pnpm supabase:web:typegen`. Prefer `Tables<'name'>` over hand-written types.

**A table/column isn't where the `schemas/` file says.**
`schemas/*.sql` is a **partial, stale mirror**. The truth is in `apps/web/supabase/migrations/` (applied
in timestamp order). See [Data model §0](../database/01-data-model.md#0-source-of-truth-read-this-first).

**Client bundle is missing Supabase URL / a `NEXT_PUBLIC_*` value at runtime.**
`NEXT_PUBLIC_*` vars are inlined **at build time** — the Vercel deploy builds on Vercel's infra so the
dashboard vars are injected. Building `--prebuilt` on a runner ships a bundle missing those values.

---

## Scheduled jobs not running

Four cron handlers exist but aren't registered in `vercel.json`: `refresh-exchange-rates`, `billing`,
`billing-cycle`, `process-email-queue`. And most crons only enforce `CRON_SECRET` when the env var is set.
See [Infra §4](../infra/01-devops.md#4-scheduled-jobs-crons) and
[API reference §3](../application/02-api-reference.md#3-crons--registered-vs-unregistered).

---

## Debugging tools

- **Logs:** app errors → Sentry; server logs → Grafana (via the Vercel log drain). Use `getLogger` with a
  context object for structured logs.
- **DB diagnostics:** query with the service-role client / Supabase SQL editor, but remember RLS when
  reproducing a user's view (a super admin sees more than a tenant).
- ⚠ The repo contains live `api/debug-*` routes and loose `debug_*.sql` files — these are **tech debt**,
  not sanctioned tools, and one (`test-usage-limits`) has no auth. Don't rely on them; don't ship more.

> ⚠️ **Never run any Supabase reset** (`supabase:web:reset`, `db:reset`) to "fix" local state — it
> destroys all data.

**Related:** [Getting started](../00-getting-started.md) · [Data model](../database/01-data-model.md) ·
[Infra / DevOps](../infra/01-devops.md)
