# Origin and destination LSP: how a party is marked on a PO or shipment today

**Last reviewed:** 2026-11-24 · **Task:** TRZ-460 (requirement LV-CFG-012) · **Feeds:** TRZ-489, TRZ-490, TRZ-491

This is a read of the code and the data model as they stand on `domestic/phase-1a`. Nothing here has been changed. It
answers the question asked before the visibility rules are built: how is a party marked as the origin LSP or the
destination LSP on a purchase order or a shipment, and what is missing for a role per shipment.

## The short answer

**Nothing marks a party as origin LSP or destination LSP today.** The platform knows one LSP per purchase order and
one LSP per shipment, and neither link says which side of the move that LSP handles. "Origin" and "destination"
exist only as places (ports and locations) and as a stage of the shipment's life, never as a role a party plays.

So an LSP that is the origin LSP on one shipment and the destination LSP on another cannot be expressed, and neither
can a shipment with two LSPs, one at each end.

## Where an LSP is linked today

### On a purchase order: one assignment at a time

A PO is given to an LSP through **`po_lsp_assignments`**
(`apps/web/supabase/migrations/20260610191246_create_po_lsp_assignments.sql`). Each row holds the PO, the shipper
account, the LSP account (`lsp_account_id`), the vendor relationship and the rate-card lane the shipper chose, and a
status: pending, accepted, declined or cancelled.

- At most one assignment per PO can be pending or accepted (unique index `uq_po_lsp_assignments_active_per_po`).
  A PO therefore has **one LSP** at a time; another can be assigned only after the first declines or is cancelled.
- There is no role, side or leg column. The lane (`lane_pair_id`) records the origin and destination **places** of the
  rate the shipper picked. The nearest thing to a side is the lane's **service scope** (`rate_card_lane_pairs.service_scope`:
  `DOOR_TO_DOOR`, `DOOR_TO_PORT`, `PORT_TO_PORT`, `PORT_TO_DOOR`, in `20250619120000_rate_card_schema_redesign.sql`),
  with the lane's charges split into origin and destination totals. That says which legs the LSP's **rate** covers;
  it is not recorded as the LSP's role on the PO, and nothing reads it to decide what the LSP sees.
- When the LSP accepts, and the shipment setting `shipment_auto_generate` is on (the default), a draft shipment is
  created and linked back through `po_lsp_assignments.shipment_id`.
  The platform setting `po_auto_accept_assignment` (off by default) changes this: when it is on, an assignment is
  saved as accepted as soon as it is made (`po-assignment-actions.ts`), and because the LSP's accept step is what
  creates the draft shipment, no shipment is created that way
  (`20260612154814_po_assignment_shipment_pointer_and_cancel_guard.sql`;
  `acceptPoAssignmentAction` in `apps/web/app/home/[account]/assigned-pos/_lib/server/assigned-po-actions.ts`).
- The `purchase_orders` table itself has no LSP column. Its `supplier` field (and the one on PO lines) is free text,
  the name of the goods supplier, and is not linked to any account.

### On a shipment: one vendor relationship

A shipment names its LSP through **`shipments.vendor_relationship_id`**
(`20260225120000_shipment_tracking_schema.sql`), the shipper-to-LSP relationship from `vendor_relationships`.

- It is a single, optional column: a shipment has **one LSP or none**.
- No other column on `shipments`, `shipment_containers`, `po_shipment_links` or `master_bills` names an LSP, an
  agent, a shipper, a consignee or a notify party. `master_bills.carrier` is a free-text carrier name.
- The column carries no database foreign key to `vendor_relationships`; the link is kept by the application.

The shipment's LSP is set in four ways, none of which records a side:

| How | Where in the code | What it does |
|-----|-------------------|--------------|
| PO assignment accepted | `assigned-po-actions.ts`, `acceptPoAssignmentAction` | When `shipment_auto_generate` is on, the draft shipment takes the assignment's vendor relationship, with phase `origin` (the first stage of its life, not a role). When it is off, no shipment is created and no LSP is set on one. |
| Shipment file upload, and the same file by email | `shipments/_lib/server/shipment-upload-core.ts`, `applyAssignedLspFromPos`; email goes through `shipment-email-processor.service.ts` into the same code | The upload template has no LSP column (`shipments/_lib/template-columns.ts`). After import, a shipment with no LSP takes the LSP that has **accepted** one of its linked POs, only if exactly one such LSP exists; otherwise it stays blank. |
| Created by hand | `shipments/_lib/server/shipment-mutations.ts`, `createShipment` | The user picks one counterparty. |
| Assigned later | `shipments/_lib/server/shipment-link-actions.ts`, `assignShipmentCounterpartyAction` | The user picks one counterparty. |

Email files are picked up by the scheduled job `apps/web/app/api/cron/process-shipment-emails/route.ts`. There is no
public or partner API that brings shipments in.

## Where "origin" and "destination" appear, and what they mean

All of these are places or a stage, not parties:

| Name | Where | Meaning |
|------|-------|---------|
| `shipments.origin_location`, `shipments.destination_location` | `20260623063522_shipment_origin_location.sql`, `20260225120000_shipment_tracking_schema.sql` | Free-text origin and destination (the upload's "Origin Port" and "Destination Port"). |
| `shipments.origin_location_code`, `destination_location_code` | `20260623120000_shipment_port_codes.sql` | UN/LOCODE of those places. |
| `master_bills.port_of_loading`, `port_of_discharge` | `20260306234717_create_master_bills_schema.sql` | Ports on the master bill. |
| `shipment_phase`: `origin`, `in_transit`, `final_mile` | `20260225120000_shipment_tracking_schema.sql` | The stage the shipment is in. |
| Rate-card lane pairs | `rate_card_lane_pairs` (via `po_lsp_assignments.lane_pair_id`) | Origin and destination places a rate applies to, and the legs it covers (`service_scope`). |
| `purchase_orders.store_name`, `country`, `po_type` (`ex_china`, `local_pick`) | `20260328214331_create_purchase_orders.sql` | Where the order is going and how it is sourced; accepting an assignment copies the store or country into the draft shipment's `destination_location`. |

Three other names could be mistaken for a role and are not one:

- `vendor_relationships.vendor_category`, `vendor_tier` and `linked_lsp_account_id`
  (`20250108121001_vendor_management_system.sql`, `20250726093523_link_lsp_profiles_to_vendor_profiles.sql`) describe
  the shipper's relationship with the LSP as a whole (mode, tier, the LSP's own account), not its side on a shipment.

- `lsp_vendors.relationship_type` (`partner`, `subsidiary`, `agent`, in
  `20250714000000_consolidated_lsp_account_management.sql`) describes how an LSP relates to its own vendors. Shipments
  and POs do not use it.
- `destination_agent` in the domestic (India) module is a kind of customer contact that receives pre-alert
  notifications (`20260823140021_dom020_customer_contacts_notification_configs.sql`). It is a different product and
  touches no freight PO or shipment. (An open change, TRZ-072, also adds it as a domestic vendor category; that is
  again the domestic module.)

The only "role" in the freight code is `Counterparty.role` (`'lsp' | 'customer'`) in
`apps/web/app/home/[account]/shipments/_lib/server/shipment-scope.ts`: whether the other account on a relationship is
the LSP or the customer, seen from the viewer. It says nothing about origin or destination.

## How visibility is decided today

Visibility follows the single link, not a role:

- **Purchase orders.** The shipper sees its own POs (`can_view_purchase_orders`). An LSP sees a PO, and its lines,
  when it holds a `po_lsp_assignments` row for that PO, in any status (policies `purchase_orders_select_assigned_lsp`
  and `po_line_items_select_assigned_lsp` in `20260610191246_create_po_lsp_assignments.sql`). The LSP's list of
  assigned POs filters on `lsp_account_id` (`assigned-pos/_lib/server/assigned-po-queries.ts`).
- **Shipments.** `public.is_shipment_party(account_id, vendor_relationship_id, level)`
  (`20260612070912_shipment_cross_account_party_access.sql`) lets in the owning account and both accounts on the
  shipment's one vendor relationship; containers, ETA history and the audit log use the same check.
  `is_shipment_manageable` adds "not cancelled" for writes.
- **Shipment documents.** Two checks split the owner side from the LSP side, `is_shipment_document_owner_party` and
  `is_shipment_document_vendor_party`, and the LSP side sees only documents with `visible_to_lsp` set, in the table and
  in the file download policy (`20260623055641_shipment_document_lsp_visibility.sql`).
- **PO-to-shipment links.** `po_shipment_links` has no read policy keyed on the LSP account. Both of its read
  policies are for members of the account that owns the link: `po_shipment_links_select` (`can_view_purchase_orders`)
  and `po_shipment_links_select_vendor_role`
  (`20260710090000_tighten_vendor_po_shipment_links_visibility.sql`), which checks for a member holding the `vendor`
  role on that owning account, not for the LSP on the assignment or on the shipment's relationship. It is therefore not
  one of the checks to rebuild on the role (item 4 below).
- **Lists in the app.** `shipmentScopeOr` in `shipment-scope.ts` builds the filter that shipment lists and counts use
  (the account's own shipments, plus any on one of its vendor relationships). It is a query filter, not an access control:
  what a viewer may read is decided by the policies above.

So an LSP on a shipment sees all of that shipment that the LSP is allowed to see at all. There is no way to give the
origin LSP less than the destination LSP, or the reverse, because the platform cannot tell them apart.

## What is missing for a role per shipment

To let the same LSP be origin on one shipment and destination on another (TRZ-489), and to filter what each side sees
(TRZ-490, TRZ-491), the platform needs:

1. **A party role on the shipment and on the PO.** A place to say "this account is the origin LSP" and "that account
   is the destination LSP" for one shipment or PO, allowing two LSPs on one shipment. The single
   `vendor_relationship_id` and the one-active-assignment rule on `po_lsp_assignments` cannot hold this; a party table
   keyed by shipment (or PO), account and role is the natural shape. Customs broker could be a role on the same table.
2. **A way to set it.** The PO assignment screen, the shipment screens and the shipment upload template have no field
   for it. The upload rule that copies the LSP from an accepted PO assignment would need to carry the role across.
3. **A default.** Every existing shipment and assignment has an LSP and no role. A rule is needed for those rows and
   for any new one where the role is not set (TRZ-489 asks for least access). The service scope of the lane the
   shipper chose is a candidate input: a `PORT_TO_DOOR` lane, for example, covers no origin leg.
4. **Visibility built on the role.** `is_shipment_party`, the PO policies for an assigned LSP, and the two
   shipment-document checks with the file download policy would test the viewer's role on that shipment, not only
   whether the viewer is on its relationship, so that a column or document can be shown to one side and hidden from
   the other at the database. The list filter `shipmentScopeOr` would follow the same rule so that lists and counts
   match what the policies allow, but it is not where access is decided.
   `visible_to_lsp` is one flag for every LSP; showing a document to one side only needs a flag per role.
5. **A foreign key on `shipments.vendor_relationship_id`** (or its replacement), so that a link cannot point at a
   relationship that no longer exists.

None of this is built. It is the scope of TRZ-489 and the rows after it.
