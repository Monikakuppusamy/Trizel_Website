# Data Model

The database — how the schema is organised, where the source of truth lives, the main tables grouped
by domain, the key enums, and the RLS model. Trizel runs on **PostgreSQL 17 via Supabase**.

**Last reviewed:** 2026-12-01 (TRZ-561: lane pairs, charges and summaries are read through their rate card, §1 Rate cards; before that 2026-12-01 TRZ-563: `vendor_relationships` is read by the shipper's own and the vendor's own (`trz_caller_is_shipper_of`, `trz_caller_is_vendor_of`), and no longer through a guest seat on either party, §3; before that 2026-11-30 the three `vendor_relationships` → `lsp_vendors` mirror triggers are `SECURITY DEFINER` with `search_path = ''`, `20261127220000`, §2 The three relationship tables; before that 2026-11-30 TRZ-095: in a built clean room neither `anon` nor `authenticated` holds TRUNCATE, REFERENCES or TRIGGER on any public table, `dom191`; before that 2026-11-30 TRZ-562: `rate_cards` UPDATE needs the card's party, restrictive `rate_cards_update_owning_party` and `rate_card_party_may_edit`, `20261130100000`; before that 2026-11-26 TRZ-560: the `rate_cards_select` policy is the host rule of decision D9 of ADR-021 (in open PR #506): a staff seat or the caller's own account or relationship, never a guest seat, §1 Rate cards; before that 2026-11-26 TRZ-559: `public.shipper_lsp_connections` reads as the signed-in user, `security_invoker = true`, §4, and the two functions that list its rows for an account's own seats; before that 2026-11-25 inbound mail, its attachment rows and the `email-attachments` files are gated by permission, with a 3-retry cap on Retry, §4 Inbound mail access and §6; before that 2026-11-25 `notifications` has a restrictive read gate and update gate keyed on `notifications.view`, `.manage` or `.dispatch`, a restrictive insert refusal for signed-in sessions, and a separate widening of those two policies for the `invoice_*`, `shipper_*` and `member` roles on their own account (no permission is granted) and an owner clause; before that the pgsodium calls behind LSP banking details and account AI keys pass the key, then the nonce, and what can read them, §7; before that 2026-11-24 TRZ-095: `anon` holds no table privilege on the platform tables `discrepancy_resolutions` and `invoice_comments`, `dom188`; before that 2026-11-24 TRZ-213: the CargoWise One mapping tables, their outside-party containment and the unmapped-code guard, `dom183`; TRZ-095: `anon` holds no table privilege on the platform tables `discrepancy_resolutions` and `invoice_comments`, `dom188`; before that 2026-11-19 TRZ-319 part 1: `trz_portal_grants`, the portal grant that will replace a guest's seat, with its backfill, `dom182`, and after Sai's second and third reads its unique keys, lock order, the vendor_relationships guard (guest seats only) and the seat trigger; before that 2026-11-17 TRZ-072: `public.vendor_category` carries the six OQ-043 vendor categories, `dom187` adds `destination_agent` and `terminal_handling`; before that 2026-11-16 TRZ-356: `rate_card_uploads`, `rate_card_upload_items` and the `rate-card-uploads` bucket; before that 2026-11-13 TRZ-197: the drawdown functions are SECURITY DEFINER with their own check, the PO update gate is `purchase_orders.manage` only, and no seat writes `spend_drawdown_ledger`, `dom144`; before that TRZ-203: a version-5 operation id on `lr_documents` is reserved for the generated document it names, `dom173`; before that 2026-11-12 TRZ-098: a direct write to `locations` needs `is_super_admin()`, `dom143`; before that 2026-11-11 TRZ-318: `trz_role_rank`, one role ladder per tenant family, `dom141`, which also amends `update_account_member_role` and `trz_role_grant_refusal`; before that 2026-11-07 TRZ-271: the master-level job number, `master_shipments.job_number` and `job_number_counters`, `dom139`; before that 2026-11-02 TRZ-316: `trz_before_user_created`, the invite-only sign-up hook, `dom137`; before that TRZ-315: the debug RPC functions `debug_vendor_rate_card_access` and `debug_line_item_validations` are dropped; before that 2026-10-18 TRZ-203: the pod_photo INSERT on `lr_documents` is gated; TRZ-095: TRUNCATE withdrawn from `anon` and `authenticated` on the domestic tables, `dom129`; before that TRZ-180: write gates on the reporting projection, the numbering series and the staging tables; before that TRZ-179: domestic write gates and the issued-invoice seal)

> **Scope note:** this document covers the platform schema under `apps/web/supabase/`. The
> `domestic/` tree adds a separate, later AR/GST invoice domain (`customer_invoices`,
> `customer_invoice_lines`, `invoice_lr_links`, `invoice_number_counters`, FIN-07/FIN-08) and the rest
> of the SVaaN domestic module. Its tables are inventoried in the "Domestic module" subsection of §1
> below; the invoice tables are frozen and documented column by column in
> [`02-invoice-schema-freeze.md`](./02-invoice-schema-freeze.md), with the change-control rule that
> governs them.

---

## 0. Source of truth (read this first)

There are two schema locations, and **only one is authoritative**:

| Location | Status |
|----------|--------|
| `apps/web/supabase/migrations/*.sql` (**~492 files**) | ✅ **The source of truth.** Applied in filename-timestamp order. Many tables exist *only* here. |
| `apps/web/supabase/schemas/*.sql` (numbered 00–82) | ⚠️ A partially-maintained declarative *mirror*. Has numbering collisions (two `52-` files), stale/duplicate definitions, and non-dependency-safe ordering. |

**Always verify against `migrations/`.** Tables that exist only in migrations include: the three
relationship tables, `lsp_profiles`, `charge_codes`, `charge_templates`, all billing/usage/pricing
tables, the InAudit `notifications` table, invoice approval tables, and more.

Several tables were **created then redesigned** across migrations (e.g. `rate_cards`,
`rate_card_lane_pairs`, `charge_templates`) — the latest migration wins. `create_team_account()` is
overloaded across several signatures.

---

## 1. Table inventory by domain

### Accounts / Auth / RBAC
`accounts` · `accounts_memberships` · `roles` · `role_permissions` · `account_custom_roles` ·
`account_role_permissions` · `invitations` · `nonces`.
(**Note:** there is *no* `super_admins` table — super-admin is a JWT claim `app_metadata.role = 'super-admin'`
+ MFA/AAL2, checked by `is_super_admin()`. `super_admins` appears only as RLS *policy* names. See
[Admin & master data](../business/07-admin-master-data.md#1-who-is-a-super-admin-access-control).)

### Rate cards
`rate_cards` · `rate_card_lane_pairs` · `rate_card_charges` · `rate_card_summaries` ·
`rate_card_approvals` · `rate_card_approvers` · `rate_card_comments` · `rate_card_customer_assignments` ·
`rate_card_weight_brackets` · `rate_card_rates` · `rate_card_uploads` and `rate_card_upload_items` (TRZ-356: one row
per uploaded file and per card in it, with status, attempts and last error; read by the uploader and the account's
staff seats (an outside-party seat reads only its own), written by whoever may upload into the account, `can_upload_rate_cards_to`; UPDATE granted on the status
columns only; no DELETE) · `charge_codes` · `charge_templates` (+
`charge_template_charges`, versioning, and v2 location junction tables) · `template_update_batches` ·
`carrier_tariffs` (+ bands) · `vendor_charge_code_mappings`.
`rate_cards` is read through one policy, `rate_cards_select` (TRZ-560, `20261127180000`): a partner seat holding its
partner grant for the cards of its own partner relationship; a staff seat on the card's account (a role that is not an
outside party's there, `trz_outside_role_on_account`; partner drafts excepted); the owner of the card's personal
account; the company named as `vendor_account_id`; and the vendor company of the card's `vendor_relationship_id` for
that relationship's shipper (its own submissions, not a customer copy made from them). A guest seat is not a read path
to the host's cards; what a guest portal reads on the host is decision D9 of ADR-021 (in open PR #506), still open. The
two relationship-keyed partner policies are left to D9. PR #506's `dom185` re-creates this policy in the older form
and must be rebased onto this rule. Pinned by `plt_rate_card_read_rule`; rollback in `docs/migrations-rollback/`. The child tables follow it (TRZ-561, `20261127200500`): `rate_card_lane_pairs_select`, `rate_card_charges_select`
and `rate_card_summaries_select` each admit a row only through an EXISTS on its rate card (charges and summaries
through their lane pair), so whoever reads the card reads its lanes, charges and summaries and no one else does. The
lanes' own-account policies and `spot_rates_view_policy` are gone; writes are unchanged. Pinned by
`plt_rate_card_children_read_rule`.
Reference data: `carriers` · `locations` · `countries` · `currencies` · `inco_terms` ·
`container_sizes` · `container_types` · `units_of_measurement` · `service_types` · `transport_modes` ·
`weight_breaks` · `unlocode_locations`/`unlocode_countries`/`location_aliases` ·
`exchange_rates`/`account_exchange_rates` · `tax_jurisdictions`/`tax_types`/`account_tax_rates`.
Every signed-in user reads the global reference tables. Writing `locations` directly needs
`is_super_admin()` (restrictive policies `locations_write_gate_insert`, `_update` and `_delete`, `dom143`, TRZ-098), as
writing `charge_codes` does (TRZ-279); TRUNCATE on `locations` is revoked from `anon` and `authenticated`.

### Invoices / Audit (InAudit)
`invoices` · `invoice_line_items` · `invoice_validations` · `invoice_validation_results` ·
`line_item_validations` · `rate_matching_rules` · `validation_exceptions` · `validation_audit_log` ·
`invoice_audit_trail` · `invoice_comments` · `invoice_approval_requests`/`_audit`/`_tokens` ·
`invoice_chain_tracking` · `bulk_validation_batches` · `discrepancy_resolutions` ·
`organizations` · `activities` · `agreement_types` · `email_settings` · `task_categories`.

### Shipments / PO tracking
`shipments` · `shipment_containers` · `shipment_eta_history` · `shipment_audit_log` ·
`shipment_lead_time_config` · `shipment_documents` · `shipment_email_imports` · `master_bills` ·
`purchase_orders` · `purchase_order_line_items` · `po_line_items` · `po_shipment_links` ·
`po_lsp_assignments` · `po_audit_log` · `po_upload_history`.

### Relationships (LSP / vendor / customer / partner)
`vendor_relationships` · `customer_relationships` · `partner_relationships` · `lsp_vendors` ·
`lsp_profiles` · `vendor_profiles` · `shipper_profiles` · `vendor_invitations` ·
`customer_invitations` · `partner_invitations` · `partner_charge_code_markups` ·
`subcontractor_charge_code_markups` · `partner_rate_notifications` · `customer_activities` ·
`trz_portal_grants` (TRZ-319, `dom182`, see §2).

### Domestic module (`domestic/`, migrations `*_dom###_*.sql`)

The SVaaN domestic air-logistics module lives in the same database. Its tables are tenant-scoped like
everything else and carry **two further layers** that the platform tables do not: restrictive SELECT
gates on the money tables (`dom064`, `dom113`) and restrictive write gates on the core transactional
tables (`dom122` to `dom127` and `dom130`, TRZ-179, TRZ-180, TRZ-195 and TRZ-203). The write-gated tables are:

| Area | Tables | Written by |
|---|---|---|
| Invoice chain | `customer_invoices`, `customer_invoice_lines`, `invoice_lr_links`, `credit_notes`, `credit_note_lines`, `provision_entries` | `invoices.create` / `invoices.admin` (`invoices.process` for tracker acts) |
| Money received | `invoice_receipts`, `spend_drawdown_ledger` | `invoice_receipts`: INSERT only (append-only by grant), `invoices.process\|create\|admin`. `spend_drawdown_ledger`: no seat writes it; `draw_down_spend_authorisation` and `reverse_spend_drawdown` do, SECURITY DEFINER, checking `invoices.create\|admin` (`dom144`, TRZ-197) |
| Purchase orders | `spend_authorisations` | `purchase_orders.manage` for every write; the issuing seat changes an authorisation only through the drawdown functions (`dom144`, TRZ-197) |
| Pricing | `customer_rate_cards`, `customer_rate_lines`, `lr_charge_lines`, `lr_cost_lines` | `rate_cards.create\|edit\|manage`; charge and cost lines also `shipments.manage` and `invoices.create\|admin` |
| Shipments | `house_records`, `lr_packages`, `lr_customer_refs`, `transport_legs`, `bookings`, `master_shipments` | `shipments.manage`; each field leg updates the LR through its own permission |
| Notifications | `pre_alerts`, `notification_dispatches` | `notifications.dispatch` |
| Reporting projection | `rpt_shipment_facts`, `rpt_invoice_facts`, `rpt_invoice_lr_facts`, `rpt_cost_facts`, `rpt_po_facts`, `rpt_projection_state` | `reports.rebuild` or `invoices.process` (the finance personas); the projector functions are `security invoker`, called by `/rpt/projection/refresh` and `/consume` |
| Numbering series | `invoice_number_counters`, `credit_note_number_counters`; `lr_number_sequences`, `job_number_counters` | `invoices.create\|admin`; `shipments.manage` (each is written by one upsert function, so INSERT and UPDATE share a set) |
| CargoWise One mapping | `cw1_charge_mappings`, `cw1_ledger_mappings` (`dom183`) | `reference_data.manage`, the permission of the charge-code catalogue the mapping keys on; every staff member reads them, and an outside-party seat reaches neither (the `dom150` containment) |
| Intake and staging | `booking_customer_refs`; `photo_upload_staging`; `outbox` (UPDATE only) | `shipments.manage`; `shipments.deliver`; `notifications.dispatch` |
| Documents | `lr_documents` (INSERT of kind `pod_photo` only; `dom130`) | `shipments.deliver` or `documents.generate`; every other kind is as before (tenant and parent-LR policies, and the money policy for `tax_invoice` and `credit_note`, `dom102`). UPDATE is not gated and is not decided |

**The job number** (`dom139`, TRZ-271, 1A-LR-023, OQ-018) is the master-level system reference vendors quote:
`master_shipments.job_number`, one per master, distinct from the LR number and the MAWB. The database issues it
as a master is inserted (trigger `trz_master_shipment_job_number` → `next_job_number`, one upsert on
`job_number_counters` keyed by account and two-digit IST year), in the tenant's `job.number_format` (default and
agreed placeholder `JOB/{yy}/{seq6}`, e.g. `JOB/26/000001`, until Broekman's convention arrives, OQ-014). It is
`NOT NULL`, **unique per account** (`master_shipments_account_job_number_uniq`), and **never changes** once issued:
the trigger refuses any change for every role, and refuses a number a signed-in seat supplies (service_role may
supply one, for a data migration). No portal table carries it, so customers never see it. Proven by
`domestic/migrations/tests/mas_job_number.test.sql`, including a two-connection race.

**The CargoWise One mapping** (`dom183`, TRZ-213, 1A-FIN-026, OQ-060) says how each Trizel charge code posts in
CW1: `cw1_charge_mappings` holds one row per account, side (`sell` for invoice charge codes, `buy` for cost codes)
and Trizel code, with the CW1 charge code, ledger and a tax code for each tax case (`cgst_sgst`, `igst`);
`cw1_ledger_mappings` holds the ledgers that are not per code (output and input tax, receivable, round-off,
credit notes, reverse charge, TDS, payable). A NULL CW1 value means "not yet agreed": the values come from the sheet
Broekman Finance signs (`domestic/docs/cw1-mapping-template.md`), never from a migration. A Trizel code is upper
case, as in `charge_tax_attributes` (`dom011`): a row loaded as `Freight` is refused. **The guard**: when the
tenant sets `cw1.mapping_enforced` to `true`, an invoice or credit note going from draft to issued while it carries a
code without a complete mapping for its own tax case is refused with `FN019` (a row inserted already issued is checked
too, but has no lines yet, so that path cannot refuse),
naming the codes (trigger `trz_cw1_mapping_guard`, before insert or update, every role; `invoiceService` and
`creditNoteService` raise `UnmappedChargeCodesError` first, before the PO draw and the number, answered 409). Both
read through one definer helper, `trz_cw1_unmapped_on_document`, which takes the switch, the mappings and the
document's lines together and refuses an API seat with no staff role on the account (`42501`). The switch ships **off**, because no tenant has a mapping yet.
A credit note is checked the same way, including one that corrects an invoice issued while the switch was off: it is
refused until its codes are mapped. Every insert and update of a mapping row is stamped by the database
(`trz_cw1_mapping_stamp`): `updated_by` is the signed-in seat and `updated_at` the time of the write, whatever the
client sends, and `created_at` keeps its first value. Earlier values are not kept (a history is still to be decided).
Proven by `domestic/migrations/tests/fin_cw1_mapping.test.sql`. Both tables carry the four `<table>_outside_party_<cmd>`
policies `dom150` puts on every tenant table, so a customer, vendor, partner, subcontractor or shipper_* seat on the
LSP's account reads and writes no mapping row (`sec_outside_party_seat.test.sql`, `outsidePartyContainment.integration.test.ts`).

An **issued customer invoice is sealed** (`dom121`): its row, its lines and its deletion are refused
by trigger for every role. The permission sets and the reasoning are in `domestic/docs/isolation-convention.md` §2.2
and in the headers of `dom121` to `dom127` and `dom130`. Four writes are **not** gated because the right set is a decision, each
listed with its reason in `UNGATED` and with its options and evidence in the `dom126` header: `devices`,
`processed_operations`, `domain_events` INSERT and `outbox` INSERT (the last two are one decision, because
`emit_domain_event` writes both rows in one call). One more is open and recorded differently: the UPDATE of
`lr_documents` (`isolation-convention.md` §2.2 rule 6). Where a route's persona list is wider than the registry's
permission the gate is the union; where a route asserts nothing it follows the permission the flow downstream already
requires; the header says which seats the difference affects.

A **version-5 operation id on `lr_documents` is the generated document's own** (`dom173`, TRZ-203):
the constraint `lr_documents_generated_id_reserved` lets a row hold one only if it is a generated row and the id is
exactly the one its kind, house record and (for a credit note) number compute (`documentOperationId`). It is a CHECK and
not a gate: it binds every writer on INSERT and UPDATE, changes no grant or policy, and takes nothing from a client that
makes its own version-4 ids (the handset). `POST /photos/chunk` answers 400 `reserved_operation_id` for such an id. A database that
already holds a row which breaks the rule cannot take the migration until that row has another operation id (`isolation-convention.md`
§2.2 rule 6; the query that lists such rows is in ADR-014 decision 3).

### Billing / Subscriptions / Usage
`billing_customers` · `subscriptions` · `subscription_items` · `orders` · `order_items` ·
`pricing_tiers` · `metered_pricing_rules` · `pricing_limit_definitions` · `pricing_tier_dynamic_limits` ·
`account_subscriptions` · `subscription_requests` · `usage_tracking` · `usage_limits` ·
`usage_events`/`usage_realtime_events` · `usage_alerts` · `billing_cycles` · `metered_charges` ·
`billing_usage_events` · `usage_email_sequences`/`email_sequences`/`email_sequence_steps`/
`usage_email_log`/`customer_email_preferences` · `shipper_account_applications` ·
`lsp_account_applications` · `account_documents`.

### Notifications / AI / Infra
`notifications` (read and update gated on `notifications.view|manage|dispatch`, or the account's `owner`, or one of the shipper staff roles (`invoice_*`, `shipper_*`, `member`) on that account, rows addressed by `user_id` always readable by the addressee, rows whose link carries a token addressee-only, no insert from a signed-in session) · `user_preferences` · `dashboard_widgets`/`user_dashboard_widgets` ·
`incoming_emails`/`email_attachments`/`email_queue` (inbound mail is permission-gated, see
[Inbound mail access](#inbound-mail-access)) · `ai_token_usage`/`ai_provider_api_keys` ·
`audit_logs`/`system_audit_log` · `migration_conflicts`/`migration_log` · `app_config`.

### Blog (marketing)
`blog_posts` · `blog_members`. Deliberately **not** account-scoped — the blog is one global
marketing surface. Authoring rights come from `blog_members.role` (`author` | `editor`),
independent of account roles and `app_permissions`. See
[`../business/09-blog.md`](../business/09-blog.md).

---

## 2. Key tables (columns worth knowing)

- **`accounts`** — `id`, `primary_owner_user_id → auth.users`, `name`, `slug` (unique, null iff
  personal), `email`, `is_personal_account`, **`account_type` CHECK (`'lsp'`,`'shipper'`)**,
  `public_data jsonb`, `base_currency varchar(3) → currencies.currency_code` (nullable).
  `base_currency` is dual-purpose because personal and team accounts share this table: on a
  **team** row it is the organisation's reporting currency, on a **personal** row it is that
  user's override. NULL means inherit — resolution is `personal ?? team ?? 'AUD'`, in
  `apps/web/lib/server/resolve-base-currency.ts`. No dedicated RLS policy: `accounts_self_update`
  already scopes writes to the row's primary owner (personal) or a holder of `settings.manage`
  (team).
- **`accounts_memberships`** — PK `(user_id, account_id)`, `account_role → roles.name`.
- **`roles`** — `name` PK, **unique `hierarchy_level`** (lower = higher authority), `description`.
- **`role_permissions`** — `role → roles.name`, `permission public.app_permissions`, unique
  `(role, permission)`.
- **`rate_cards`** — `account_id`, `rate_card_id` (human ID, unique/account), `carrier_id`,
  `effective_from/to`, `base_currency` (**NOT NULL** since `20260722120000`),
  `vendor_relationship_id`, `partner_relationship_id`, `approval_status` CHECK
  (`draft`/`submitted`/`approved`/`rejected`/`revision_requested`/`pending`), versioning
  (`version_number`, `is_latest_version`, `parent_rate_card_id`). UPDATE from a signed-in session needs the card's party as
  well as a permissive policy (restrictive `rate_cards_update_owning_party`, helper `rate_card_party_may_edit`,
  `20261130100000`, TRZ-562), and the account columns are fixed by the TS-027 guard (`20261127150000`).
- **`rate_card_lane_pairs`** — `rate_card_id`, `service_scope public.service_scope`, port codes,
  container type/size, `lane_valid_from/to`.
- **`rate_card_charges`** — `lane_pair_id`, `charge_code_id`, `charge_amount`, `charge_currency`,
  `charge_segment` (`ORG/PTP/DEST/MGMT`), `exchange_rate_to_base`, `base_currency_amount`.
- **`invoices`** — `account_id`, `invoice_number` (unique/account, nullable), `carrier_id`,
  `vendor_account_id`, `total_amount`, **`status public.invoice_status` default `received`**,
  `extracted_data jsonb`.
- **`invoice_line_items`** — `invoice_id` (cascade), `line_number`, `activity_id`, `quantity`,
  `unit_rate`, `total_amount`.
- **`shipments`** — `account_id`, `po_number` (unique dropped for split-container), `shipment_number`
  (HBL), `container_number`, `master_bill_id`, `vendor_relationship_id`, 14 milestone dates,
  **`status public.shipment_status`**, `phase public.shipment_phase`, `is_at_risk` (frozen — see
  [shipments doc](../business/04-shipments-po.md#5-at-risk--how-it-works-important)),
  `po_link_status public.shipment_po_link_status`, `raw_po_reference`.
- **`purchase_orders`** — `account_id`, `po_number`, `revision_number`, `po_type public.po_type`,
  `status public.po_status`, `raw_file_url/_name`.

### The three relationship tables

| Table | Connects | Key columns |
|-------|----------|-------------|
| `vendor_relationships` (`20250108121001`) | `shipper_account_id` → `vendor_account_id` (LSP) | `vendor_code`, `vendor_status`, `vendor_tier`, perf metrics, `vendor_data jsonb`. Unique `(shipper, vendor)`; trigger enforces account types. Three triggers keep `lsp_vendors` in step: `sync_vendor_to_lsp_vendors` (`AFTER INSERT OR UPDATE`) mirrors an active row whose vendor is an LSP; `sync_lsp_vendor_relationships` (`AFTER INSERT OR UPDATE`) and `handle_vendor_relationship_deactivation` (`AFTER UPDATE`, when `vendor_status` changes) key on a vendor that is an LSP owner's personal account, and add or switch off the shipper as a customer in that owner's LSP. Since `20261127220000` all three are `SECURITY DEFINER` with `search_path = ''`, so a shipper's update is not refused for want of a write on the LSP's `lsp_vendors`, and the last two now act on a shipper's write too (before, a shipper could not see the owner's LSP and they did nothing), which is intended. The first one's upsert also switches an existing mirror row back on and overwrites its `vendor_code`; nothing reads `lsp_vendors.is_active` today. |
| `customer_relationships` (`20250719000001`) | `lsp_account_id` → `customer_account_id` (shipper) | `customer_code`, `customer_status`, `customer_data jsonb`. Auto-synced from vendor_relationships. |
| `partner_relationships` (`20250820213810`) | `primary_lsp_account_id` → `partner_user_id` (**user**) | `partner_code`, `status`, `markup_percentage`, `markup_type`. |

**Portal grants (TRZ-319, `dom182`, ADR-021).** `trz_portal_grants` records one person's portal access to a host
company through one relationship. It is the record that will replace a guest's seat on the host's account.

- **Columns:**
  - `kind`: customer, vendor, partner or subcontractor;
  - exactly one typed relationship foreign key (`customer_relationship_id`, `vendor_relationship_id`,
    `partner_relationship_id`, `subcontractor_relationship_id`), which cascades on delete;
  - `account_id`: the host, copied from the relationship by a trigger;
  - `guest_account_id`: the guest company's own account, also copied by the trigger (for a partner, the person's
    personal account);
  - `user_id`, `status` (active or revoked), and grant and revoke stamps.
- **Access:**
  - `authenticated` may only read it: the grantee, or host staff holding `members.manage`. It is also contained on
    select (`isolation-convention.md` §2.4).
  - **Exception, a shipper host:** the containment policy and revoke's outside-party check use dom150's test, which
    counts every `shipper_*` role as outside on every account. So on a shipper, a `shipper_*` seat holding
    `members.manage` (for example `shipper_account_manager`) can neither read nor revoke the vendor grants: only the
    shipper's primary owner can, or the vendor's seat is removed. It fails closed (ADR-021 D10, to settle before
    Part 3). Pinned by `plt_portal_grants.test.sql` SHP-01 to SHP-04.
  - Written by `trz_issue_portal_grant` and `trz_backfill_portal_grants` (both service_role, and both refuse an API
    session in their own body), revoked by `trz_revoke_portal_grant` (the grantee, or host staff holding
    `members.manage` who are not an outside party on the host; anyone else, and an unknown grant id, gets one plain
    `not permitted`) and by the relationship trigger below.
- **Functions:**
  - `has_portal_grant(host, kind)`: the session question part 2 will put in place of
    `has_role_on_account(host, '<guest role>')`. It is true only while the person still works for the guest company
    (`trz_holds_seat_on(user, account, kind)`): their personal account, an account they own, or a seat there in a role
    **inside** its family. A guest seat on the guest company (dom141 `trz_outside_role_on_account`) does not count, and
    a `shipper_*` seat counts only on a company that is not an LSP (never for a vendor or subcontractor grant, never on a
    company that acts as an LSP, whatever its `account_type`: the LSP of a customer, subcontractor or partner
    relationship, the vendor of a vendor relationship, or a holder of `lsp_*` seats). The same check runs on every
    insert of a grant.
  - `trz_my_portal_grants()`: the caller's own active grants.
  - `trz_backfill_portal_grants()`: service_role only, idempotent.
- **Integrity:** a grant's kind, relationship, person, host and guest never change after it is written. When a
  relationship row is re-pointed at another host or guest company, a trigger on each of the four relationship tables
  (`trz_portal_grants_follow`) **revokes** its grants, which keep naming the companies they were written for; a grant is
  never carried to the new company. No re-point is refused because of a grant. The triggers fire on every update and
  decide on the final row, so a re-point made by a `BEFORE` trigger (`validate_vendor_relationship`) is seen too.
- **Unique keys:**
  - one grant per (relationship, person, host, guest), so a person whose relationship was re-pointed can be granted
    again on the new companies;
  - at most one active grant per (relationship, person).
- **Vendor relationships (dom182 section 3b).** For a caller who holds a guest seat on the shipper
  (`trz_guest_seat_accounts`), `vendor_relationships` carries three restrictive policies and a `BEFORE UPDATE` trigger:
  - insert and delete are refused;
  - update is allowed only on its own vendor row (`trz_caller_is_vendor_of`), and only of the profile columns the
    vendor onboarding and profile screens write;
  - the shipper's own staff (`shipper_*` roles) are not guests and are unaffected;
  - the trigger is SECURITY INVOKER and acts only when `current_user` is `authenticated` or `anon`, so definer
    functions such as `merge_vendor_rate_cards_to_lsp` are not refused.
- **Who reads a vendor relationship (TRZ-563, `20261127190500`).** One read policy, `vendor_relationships_select`:
  the shipper's own (`trz_caller_is_shipper_of`) or the vendor's own (`trz_caller_is_vendor_of`). Both are
  `trz_holds_seat_on` for the caller: the party's personal account, its primary owner, or a seat in a role inside its
  family, a `shipper_*` seat counting only on a company that acts as no LSP. A guest seat on either party (customer,
  vendor, partner, subcontractor, `shipper_*` on an LSP) is not a read path; what a guest portal may read on the host is
  decision D9 of ADR-021 (open PR #506). A vendor seated on a shipper still reads its own relationship, as the vendor
  party; a vendor on its personal account on the terms it had before (a seat on the shipper, or a membership row on its
  personal account), because the seat made the relationship and the upload and rate card policies read it as the
  caller. The writes keep the expressions of the old `shipper_all` policy, as `vendor_relationships_shipper_insert`,
  `_update` and `_delete`, under dom182's restrictive policies above. Test:
  `domestic/migrations/tests/plt_vendor_relationship_read_rule.test.sql`.
- **A grant follows the seat (dom182 section 2c).** A trigger on `accounts_memberships` revokes a person's active
  grants of a kind on a host when their seat there in that guest role is deleted or its role changes away from it.
- **Locks:**
  - revoke checks the caller before it locks the grant;
  - the backfill reads its relationships `FOR SHARE`;
  - both are proven with two sessions by `domestic/scripts/portal-grant-lock-order.sh` (clean room step 6d).
- **The backfill** gave every existing guest seat its grant. Seats that matched no relationship, or whose person does not
  work for the guest company, are listed by the service_role-only view `trz_guest_seats_without_grant`.
- **Not used yet.** Part 1 only: nothing reads the grant, and guests still reach the platform through their seats until
  parts 2 to 4.

---

## 3. Key enums

| Enum | Values |
|------|--------|
| `app_permissions` | base (`roles/billing/settings/members/invites.manage`) + `invoices.*`, `rate_cards.*`, `carriers.*`, `organizations.*`, `email_settings.*`, `reports.*`, `vendors.*`, `rfq.*`, `analytics.*`, `connections.*`, `shipments.*`, `audit.*`, `purchase_orders.*`, `tax_rates.*`, `subcontractors.manage`, `partners.manage` |
| `account_type` | *(not an enum)* — CHECK text `('lsp','shipper')` on `accounts` |
| `invoice_status` | `received, processing, extracted, validated, discrepancy_found, approved, disputed, paid` |
| `discrepancy_type` | `rate_mismatch, quantity_mismatch, service_mismatch, surcharge_mismatch, currency_mismatch` |
| rate card `approval_status` | *(CHECK text)* `draft, submitted, approved, rejected, revision_requested, pending` |
| `service_scope` | `DOOR_TO_DOOR, DOOR_TO_PORT, PORT_TO_PORT, PORT_TO_DOOR` |
| `shipment_status` | `created, booked, in_transit, arrived, customs, delivered, completed, cancelled` |
| `shipment_phase` | `origin, in_transit, final_mile` |
| `shipment_po_link_status` | `matched, unmatched, no_po` |
| `mbl_status` | `pending, departed, in_transit, arrived, closed` |
| `po_status` / `po_type` | `draft, active, shipped, closed` / `ex_china, local_pick` |
| `vendor_category` (domestic, `partner_vendors.category`, not null) | `airline, pickup_transport, delivery_transport, interbranch` (`dom078`), `destination_agent, terminal_handling` (`dom187`, TRZ-072): the six OQ-043 categories, a frozen list with no catch-all. `VENDOR_CATEGORIES` in `domestic/packages/domain/src/rateCardService.ts` is the same list; `domestic/packages/domain/tests/vendorCategories.test.ts` fails when the two differ or leave the six |
| others | `transport_mode`, `container_type`, `notification_type/channel`, `task_status`, `ai_provider`, `usage_metric_type`, + MakerKit billing enums |

---

## 4. Row Level Security (RLS)

RLS is the authorization layer. Every tenant-scoped table has RLS enabled and policies keyed on
`account_id`.

**Core helper functions** (all `SET search_path=''`):

| Function | Purpose |
|----------|---------|
| `has_permission(user_id, account_id, permission)` | The workhorse — joins memberships → role_permissions. |
| `has_role_on_account(account_id, role?)` | Membership check (SECURITY DEFINER). |
| `accounts_with_any_permission(permissions text[])` | Set form of `has_permission` for RLS (`20261127115000`): the accounts in which the **caller** (`auth.uid()` only) holds any of the given permissions, through a system role or an active custom role. Constant arguments, so a policy `account_id in (select ...)` is evaluated once per query. SECURITY DEFINER, `search_path=''`, not executable by `anon`. |
| `is_account_owner(account_id)` | True if caller is `primary_owner_user_id`. |
| `is_team_member` / `is_account_team_member` | Team membership checks. |
| `can_action_account_member(account, user)` | Hierarchy-aware member management guard. |
| `update_account_member_role(account, user, role)` | The platform's member role change (`dom136`): the caller holds a seat on the account, `can_action_account_member` on the member, the new role is not an outside-party role (`trz_outside_party_grant_refused`, `dom135`), `owner` comes only from the primary owner (`trz_owner_grant_refused`), and it is at or below the caller's. SECURITY DEFINER, called as the signed-in user. |
| `has_more_elevated_role` / `has_same_role_hierarchy_level` | Role hierarchy comparisons, on the role's rank on that account (`trz_role_rank`). |
| `trz_role_rank(account, role)` / `trz_outside_role_on_account(account, role)` | `dom141` (TRZ-318). The per-family ladder: `hierarchy_level` for a role inside the account's family, `1000 + hierarchy_level` for one outside it (customer, partner, subcontractor and vendor everywhere; `shipper_*` on an `lsp` account. Not `lsp_*` on a `shipper` account, because `shipper` is the `account_type` default and LSP tenants made by `create_team_account` carry it). SECURITY INVOKER. `can_action_account_member`, `get_account_members` and `team_account_workspace` read it too. |

**Standard policy pattern:** SELECT = member or owner; INSERT/UPDATE = `has_permission(... '<resource>.manage')`;
DELETE = owner. **Cross-account** reads (e.g. an LSP vendor reading a shipper's shipments) add an OR
clause checking the relationship (`vendor_account_id`).

### Inbound mail access

`incoming_emails`, `email_attachments`, `shipment_email_imports` and the `email-attachments`
storage bucket are gated by **permission**, not by membership (`20261127115000`,
`20261127120000`). Restrictive policies `TO authenticated` are AND-ed with the original
`has_role_on_account` policies:

| What | Who (signed in) |
|------|-----------------|
| Read a mail (`incoming_emails`), its attachment rows and its attachment files | `invoices.process` or `invoices.admin` for `entity_type = 'invoice'`; `shipments.manage` for `entity_type = 'shipment'`; custom roles count, switched-off ones do not |
| Read `shipment_email_imports` | `shipments.manage` |
| Insert, delete (rows) or upload, update, delete (files) | nobody; the ingest webhook, the `process-incoming-emails` edge function and the shipment cron use the service role, which bypasses RLS |
| Update a mail | only `status`, and only **Retry**: `failed` to `processing` on an invoice mail. A trigger (`incoming_emails_guard_signed_in_update`) refuses every other column and transition from a user session |

**Retry limits.** `incoming_emails.retry_count` (integer, default 0) counts signed-in Retries and is
written only by that trigger. A mail can be retried at most **3** times, and not within 60 seconds of
its last change (SQLSTATE `54000` and `55000`, answered as HTTP 429 by
`PUT /api/incoming-emails/[emailId]/status`). The service role can reset the counter.

**Attachment files.** An object in `email-attachments` is readable when the attachment row naming it
(`email_attachments.storage_path`, indexed) is readable by the caller and sits under the object's own
account folder, so file access always equals the row permission. Seats without it cannot list or
download files, and nobody signed in can write or delete them.


**SECURITY DEFINER note:** these functions bypass RLS, so they must validate access internally.
`SECURITY DEFINER` is used heavily (~500 occurrences) and there is a long trail of migrations that
exist purely to fix `search_path` and RLS-advisor warnings — treat any new SECURITY DEFINER function
with care and always `SET search_path = ''`. Every function in `public` that `authenticated` can execute is
an API endpoint at `/rest/v1/rpc/<name>`, so a debug or one-off function must not ship either: TRZ-315 dropped
`debug_vendor_rate_card_access` (a SECURITY DEFINER read across tenants) and `debug_line_item_validations`, and
`20261103120100_drop_remaining_debug_functions_and_restrict_sample_data.sql` dropped `debug_approval_request` and
`debug_current_user_info` and revoked EXECUTE on the sample-data functions `create_sample_invoice_data` and
`seed_sample_exchange_rates` from `PUBLIC`, `anon` and `authenticated` (only `service_role` and the owner can run
them). `import_sample_rate_cards(uuid, integer)` has no caller anywhere (and its INSERT names a column,
`rate_cards.service_type_id`, that the applied chain does not have), so it is revoked from `PUBLIC`, `anon` and
`authenticated` too, with its `p_count` capped at 100. One sample-data function stays callable by `authenticated`
as a product feature, a decision for the product owner: `import_sample_rate_cards_for_account(uuid)`, which the vendor
page's import button calls and which checks the caller's permission on the target account. It is defined only in
`migrations_backup`, so it exists on a database that was given that file and not on one built from `supabase/migrations`
alone. `apps/web/supabase/tests/database/no-debug-functions.test.sql` fails if a `debug_*`
function returns or any of the dropped or revoked functions is executable by `anon` or `authenticated`. On a
database built from the migration chain alone those assertions are regression guards, and the test carries a negative
control that shows its name-pattern query does find a planted function.

**Auth hook: invite-only sign-up.** `public.trz_before_user_created(event jsonb)` (`dom137`, TRZ-316) is the
function Supabase Auth's `before_user_created` hook calls before it creates any user. It returns `{}` when the
address holds an open invitation (`invitations` not expired; `partner_invitations` / `vendor_invitations`
`pending` and not expired; each expiring no more than 30 days ahead, `dom138`; case and surrounding spaces ignored) and
`{"error": {"http_code": 403, "message": "Sign-up is by invitation only"}}` otherwise. It is `SECURITY DEFINER`
because the hook runs as `supabase_auth_admin`, which holds no grant on those tables; EXECUTE is held by
`supabase_auth_admin` only (revoked from PUBLIC, `anon`, `authenticated` and `service_role`), so no API caller
can use it to test whether an address was invited. The hook itself is switched on in `apps/web/supabase/config.toml`
locally and in the dashboard for each hosted project (`docs/infra/01-devops.md` §1).

**Views** must use `security_invoker=true`, and a migration that drops and re-creates a view must say so again,
because `CREATE VIEW` without the option makes a view that reads as its owner. `public.shipper_lsp_connections`
(a shipper's vendor connections and the customer-type connections of its members, one row per pair) reads as the
caller: the policies on `vendor_relationships`, `accounts` and `accounts_memberships` decide which connections a
signed-in user reads, which is the connections of the accounts the user holds a seat on (what a guest seat reads
follows those policies under decision D9 of ADR-021, in open PR #506)
(`20261127170000_shipper_lsp_connections_reads_as_caller.sql`); `anon` holds no SELECT on it. A member of an account
reads that account's whole list through `get_shipper_lsp_connections(shipper account)` or
`get_lsp_shipper_connections(LSP account)`, both `SECURITY DEFINER`, which check the caller's seat on the account they
are given and refuse a seat held as an outside party (`trz_outside_role_on_account`: customer, vendor, partner,
subcontractor, `shipper_*` on an LSP); the Vendors page and the dashboard counts read through them. Test:
`apps/web/supabase/tests/database/shipper-lsp-connections-reads-as-caller.test.sql`, which reads the view's options and
reads it as members of different tenants, so a later re-creation without the option fails it. The **admin client** (`getSupabaseServerAdminClient`)
bypasses RLS entirely — used only in crons/webhooks/admin ops with manual checks.

**Domestic module: restrictive permission gates.** The standard pattern above is tenant isolation. For the
SVaaN domestic tables a second layer of `AS RESTRICTIVE ... TO authenticated` policies ANDs onto it, keyed
on `public.trz_may_see(account_id, array['<permission>', ...])`: one per command (never `FOR ALL`), named
`<table>_write_gate_<command>` for writes (`dom122` to `dom127`, `dom130`) and `_visibility` / `_money_visibility` for
reads (`dom064`, `dom113`). Restrictive policies can only take access away, so the permissive tenant policies
are untouched. `SECURITY DEFINER` functions are not affected (the owner bypasses RLS); `SECURITY INVOKER`
functions write as the caller, so the permission of the seat that calls them is on the policy. The census in
`domestic/packages/domain/tests/writeGates.integration.test.ts` fails when a domestic table with DML grants
has neither a gate nor a reasoned exception.

**Domestic module: table privileges.** A policy governs rows, not privileges. `TRUNCATE` is a table privilege that
row security does not apply to, so `dom129` (TRZ-095) revokes it from `anon` and `authenticated` on all 62 tables
the domestic migrations create, and the same census requires every domestic table to have that revoke on record
in a domestic migration and asks the database whether either role still holds the privilege. What is not
covered, and the fact that the hosted project has not been read, are in
`domestic/docs/isolation-convention.md` §2.3 and in the header of `dom129`.

**TRUNCATE, REFERENCES and TRIGGER (TRZ-095, `dom191`).** Row security does not govern these three table privileges.
Since `dom191`, in a built clean room, neither `anon` nor `authenticated` holds any of them on a table or view in
`public`: `authenticated` lost all three on `discrepancy_resolutions`, `invoice_comments`, `user_preferences`, `user_dashboard_widgets` and
`customer_email_preferences` (it keeps SELECT, INSERT, UPDATE and DELETE), and both roles lost REFERENCES and TRIGGER on
the 66 domestic tables. `domestic/migrations/tests/sec_unscoped_table_privileges.test.sql` fails by name on any of the
three restored; its whole-schema checks assume the clean room's default privileges, and the hosted projects have not
been read (dom129's header has the read-only statement that answers it per project). Default privileges are unchanged (a
founder decision).

**Platform `discrepancy_resolutions` and `invoice_comments`: anon.** Platform migration 20250616120004 granted all
seven table privileges on both to `anon`, while every policy on them is `to authenticated` and every caller is a
signed-in session or `service_role`. `dom188` (TRZ-095) revokes all of them from `anon`; `authenticated` and
`service_role` keep theirs, and dom129's header, which still says `anon` holds TRUNCATE on both, is superseded on that
point. In a built clean room, `domestic/migrations/tests/sec_anon_table_privileges.test.sql` fails when `anon` holds
any privilege on a table or view in `public`, at table or column level, beyond SELECT on `blog_posts`. That is a
clean-room statement: on a Supabase stack the default privileges give `anon` SELECT on most of `public`, and what keeps
it out there is that it has no USAGE on the schema.

**Platform `invitations`: the token column.** `invite_token` is a credential (whoever holds it is treated as the
invitee), so `dom135` (TRZ-032) gives `authenticated` SELECT on every column of `public.invitations` except
`invite_token`, UPDATE on `role` and `expires_at` only, and takes every privilege on the table from `anon`. A
`select *` on this table from a signed-in session is refused (42501); read named columns, or use the service role
where the token is needed (the join and accept routes, the invitation emails). `invitations_update` requires
`invites.manage`, that the caller out-ranks or equals both the current and the new role, and that the new role is not
an outside-party role (`trz_outside_party_grant_refused`, which asks `trz_outside_party_role`) and is not `owner`
unless the caller is the primary owner (`trz_owner_grant_refused`), unless the role is unchanged; the old
`is_cross_account_type_invitation` exception is gone. Tests: `domestic/migrations/tests/plt_invitation_token_and_role_gate.test.sql`.

---

## 5. Migration workflow

> ⚠️ **Never run any Supabase reset command** (`supabase:web:reset`, `db:reset`) — it destroys all data.

```bash
# New table/change: create a migration
pnpm --filter web supabase migration new <descriptive_name>
# write SQL into apps/web/supabase/migrations/<timestamp>_<name>.sql
pnpm --filter web supabase db push        # apply
pnpm supabase:web:typegen                 # regenerate database.types.ts
```

- **Migrations only** contain schema changes (CREATE/ALTER TABLE/FUNCTION). **Never** put
  dev-only/seed data in a migration — that goes in `seed.sql` / `seeds/`.
- After schema changes, regenerate types and prefer inferring app types from them:
  `import { Tables } from '@kit/supabase/database'; type Account = Tables<'accounts'>;`.
- Migration history is large; recent themes (2026-06/07) are **shipment/PO cross-account visibility
  RLS hardening** and **rate-card data-integrity constraints** (latest: `20260722120000` — rate_cards
  `base_currency` NOT NULL).

---

## 6. Storage buckets

| Bucket | Contents | Access |
|--------|----------|--------|
| `invoices` | Uploaded invoice files | `account_id` path isolation |
| `email-attachments` | Inbound email attachments | `account_id/emailId/…`; read: the permission that gates the mail (`invoices.process`/`invoices.admin`, or `shipments.manage` for shipment mail); no signed-in write or delete (service role only) |
| `shipment-documents` | Shipment/container docs (private, 20 MB, PDF/JPG/PNG/TIFF) | `account_id` path + `visible_to_lsp` |
| `account_image` | Account/avatar images (public) | filename UUID = account |
| `po_documents` | PO raw files | `account_id` path |
| `rate-card-uploads` | Uploaded rate-card files (private, 10 MB, CSV/Excel), `{account_id}/{upload_id}/{file}` (TRZ-356) | read: the owner of the object, or a staff seat on the path's account (a guest seat there, one `trz_outside_party_role` names, reads only what it uploaded); write: `can_upload_rate_cards_to` the path's account (a member, or an active vendor) |
| `blog_media` | Blog cover/inline images (public, 10 MB, images only) | **exception:** blog membership + `<user_id>/…` path |

Storage RLS must validate access using `account_id` in the path — with one deliberate
exception. `blog_media` holds marketing-site images, which belong to no account, so writes
are gated on `public.is_blog_member()` and objects are pathed by author id instead.

---

## 7. Gotchas

- **`migrations/` is the source of truth**, not `schemas/` (§0).
- **`account_type` is CHECK text, not an enum.**
- **Enums are extended via `ALTER TYPE ... ADD VALUE`** across many migrations — the base
  `schemas/01-enums.sql` is not the full list.
- **Some tables have near-duplicate cousins** (`po_line_items` vs `purchase_order_line_items` — the
  canonical PO line-item table is `purchase_order_line_items`; the RPC was fixed to target it).
- **`invoice_status` gained `extracted`** (Plan 50-18); some queue predicates may not yet include it
  (see [invoice audit gotchas](../business/03-invoice-audit.md#9-rules--gotchas)).
- **Encrypted columns use pgsodium and the database setting `vault.app_key`.** `lsp_profiles.banking_details`
  (written by `update_lsp_banking_details`, through `encrypt_banking_details`) and
  `ai_provider_api_keys.encrypted_api_key` (`encrypt_ai_provider_api_key`, read by `decrypt_ai_provider_api_key`
  and `get_ai_provider_api_key`) hold `{encrypted_data, nonce}`, both base64, from pgsodium's deterministic AEAD
  with the account id as additional data, so a value moved to another account does not decrypt. The key is
  32 bytes, set per project as `'\x'` and 64 hex characters, never in the repository. Until
  `20261125160000_pgsodium_calls_pass_key_then_nonce.sql` these functions passed the nonce where pgsodium takes
  the key and failed on every call, so nothing was ever stored encrypted. Reading is still limited: the
  view `lsp_profiles_decrypted` runs as the caller (`security_invoker`), and neither `authenticated` nor
  `service_role` may execute pgsodium's functions, so only `postgres` can read it, and no screen reads decrypted
  banking details yet. Because the settings form therefore opens with the bank fields empty and sends only
  what was typed, `update_lsp_banking_details` **merges** into the stored value (a key sent replaces, a key
  not sent is kept, a key sent as `''` is cleared) under a row lock, and fails rather than overwriting a
  value it cannot decrypt. Test: `apps/web/supabase/tests/database/pgsodium-encryption.test.sql`.

---

## Key files & references

- Migrations: `apps/web/supabase/migrations/` (authoritative).
- Schema mirror: `apps/web/supabase/schemas/` (numbered, partial).
- Seeds: `apps/web/supabase/seed.sql`, `apps/web/supabase/seeds/`.
- Generated types: `packages/supabase/.../database.types.ts` (via `pnpm supabase:web:typegen`).
- Config: `apps/web/supabase/config.toml`.

**Related:** [Application architecture](../application/01-architecture.md) ·
[Accounts & RBAC](../business/01-accounts-rbac.md) · [Infra / DevOps](../infra/01-devops.md)
