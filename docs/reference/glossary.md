# Glossary

Freight/logistics and platform terminology used across Trizel. Where a term maps to something
concrete in the code or data model, that mapping is noted.

**Last reviewed:** 2026-11-24 (TRZ-338: lane pairs and lanes, from the legacy repository; before that 2026-11-19 TRZ-319: a portal grant also ends when its guest seat is removed or changes role; before that 2026-11-16 TRZ-319: guest seat, portal grant; before that 2026-11-11 TRZ-318: tenant family; before that 2026-11-07 TRZ-271: job number and LR)

---

## Freight & logistics terms

| Term | Meaning |
|------|---------|
| **Shipper** | The party that owns the goods being moved (importer/exporter/forwarder). Receives and pays freight invoices. On the platform: an account with `account_type = 'shipper'`. |
| **LSP** (Logistics Service Provider) | A forwarder/carrier-agent that provides freight services and issues invoices. On the platform: `account_type = 'lsp'`. Also called "forwarder" or "vendor" (from the shipper's side). |
| **Carrier** | The actual transport operator (shipping line, airline). Reference data in `carriers`. |
| **Freight forwarder** | An intermediary that arranges shipments on behalf of shippers; here, usually an LSP. |
| **BOL / BL** (Bill of Lading) | The transport document/contract for a shipment. |
| **MBL** (Master Bill of Lading) | The carrier-issued master bill covering a vessel movement. Top of the shipment hierarchy → `master_bills`. Carries vessel milestones (ETD/ATD/ETA/ATA). |
| **HBL** (House Bill of Lading) | The forwarder-issued bill for an individual consignment under an MBL. **On the platform an HBL = one `shipments` row.** |
| **HAWB / MAWB** | House / Master Air Waybill — the air-freight equivalents of HBL/MBL. |
| **Job number** (domestic) | The master-level system reference vendors quote: one per consolidation or master shipment, distinct from the LR number (one per consignor and consignee pair) and the MAWB (the airline's). Customers never see it. `master_shipments.job_number`, issued by the database from `job.number_format` (placeholder `JOB/{yy}/{seq6}`), unique per tenant and never changed (TRZ-271, 1A-LR-023, OQ-018, `dom139`). |
| **LR** (Lorry Receipt, domestic) | The consignment note for one consignor and consignee pair. `house_records.lr_number`, numbered from `lr.number_format`. Several LRs ride one master shipment. |
| **FCL** (Full Container Load) | A shipment filling a whole container. Trizel currently supports FCL only. |
| **LCL** (Less than Container Load) | Shared-container shipment. Out of scope currently. |
| **Container** | The physical box. Types like `40HC` (40ft high-cube). `shipment_containers`; ISO 6346 numbering. |
| **POL / POD** | Port of Loading / Port of Discharge. |
| **Origin / Destination** | The endpoints of a lane; may be ports or door locations depending on service scope. |
| **UN/LOCODE** | UN Code for Trade and Transport Locations — the 5-char port/place code (e.g. `AUMEL` = Melbourne). Validated on rate-card upload. Reference: `locations` / `unlocode_locations`. |
| **Incoterm** | International Commercial Term (EXW, FOB, CIF, DDP…) defining cost/risk split between buyer and seller. Reference: `inco_terms`. |
| **Service scope** | How much of the door-to-door journey a rate covers: `DOOR_TO_DOOR`, `DOOR_TO_PORT`, `PORT_TO_PORT`, `PORT_TO_DOOR`. Keys a rate-card lane pair. |
| **Transport mode** | Sea / air / road / rail. Reference: `transport_modes`. |
| **Lane / Lane pair** | A priced origin→destination route (at a given service scope). `rate_card_lane_pairs`. Mostly interchangeable, but the rate card detail page's **Lane Pairs & Charges** tab counts them separately: **lane pairs** = distinct origin→POL→POD→destination routes, **lanes** = `rate_card_lane_pairs` rows, which is the larger number when one route is priced more than once (different container sizes, carriers or validity windows). |
| **Milestone** | A dated event in a shipment's life (booking, ETD, ATD, ETA, ATA, gate-in, customs clearance, delivery, empty return…). Trizel tracks 14. |
| **ETD / ATD / ETA / ATA** | Estimated/Actual Time of Departure / Arrival. |
| **Gate-in** | When a container is delivered into the port terminal before loading. |
| **Empty pickup / Empty return** | Collecting an empty container before stuffing / returning it after unstuffing. |
| **Demurrage / Detention** | Penalty charges for keeping a container too long at the port (demurrage) or outside the port (detention). |
| **THC** (Terminal Handling Charge) | A common port-side charge line on freight invoices. |
| **Transit time** | Days from departure to arrival for a lane. |
| **Cut-off** | The deadline to deliver cargo/documents before a vessel sailing. |
| **Charge / Charge code** | An individual cost line (ocean freight, THC, documentation…). A 4-digit **charge code** classifies it; catalog in `charge_codes`. |
| **Charge segment** | Grouping of charges by journey stage: `ORG` (origin), `PTP` (port-to-port), `DEST` (destination), `MGMT` (management). Driven by `charge_codes.segment`. |
| **Spot rate** | A one-off/short-validity rate, distinct from a contracted rate; takes precedence in lane selection. |
| **RFQ** (Request for Quote) | A request from a shipper for rates from vendors/LSPs. |
| **PO** (Purchase Order) | The order the goods relate to; a shipment fulfils one or more POs. `purchase_orders`. |
| **Ex-China / Local pick** | PO types (`po_type`): goods shipped from origin vs picked up locally. |

---

## Platform & product terms

| Term | Meaning |
|------|---------|
| **InAudit** | The internal brand for Trizel's core value — automated freight **invoice audit** against rate cards. |
| **Account** | The top-level tenant entity (`accounts`). Personal (MakerKit-internal) or team (a business, shipper or lsp). |
| **Account type** | `shipper` or `lsp` — a CHECK-text column, not an enum. Drives dashboards, nav, pricing. |
| **Vendor relationship** | A shipper's link to its LSP vendor (`vendor_relationships`). |
| **Customer relationship** | An LSP's link to its shipper customer (`customer_relationships`) — the mirror of a vendor relationship, auto-synced. |
| **Partner relationship** | LSP-to-LSP subcontracting link with a markup (`partner_relationships`). |
| **Vendor / Customer / Partner (as roles)** | A user acting inside another account through a relationship, which drives the dashboard or portal they see. Today this is a **guest seat** (see below), which TRZ-319 is replacing with a portal grant. |
| **Guest seat** | A row in `accounts_memberships` that seats an outside party (role `customer`, `vendor`, `partner` or `subcontractor`) on the **host** company's account rather than its own. It carries team permissions on the host, which is why TRZ-319 removes it (ADR-021). |
| **Portal grant** | A row in `trz_portal_grants` (`dom182`, TRZ-319): one **person** may use the portal of one **relationship** (customer, vendor, partner or subcontractor), with no team role on the host. Valid only while that person still works for their own company. Checked with `has_portal_grant(host, kind)`; written by `trz_issue_portal_grant` and the backfill, ended by `trz_revoke_portal_grant`, by re-pointing its relationship at another company (a grant never moves), or by removing the person's guest seat on the host or changing that seat's role away from the guest role. Part 1 creates and backfills it; nothing reads it until Part 2. |
| **Rate card** | The agreed freight price list between a shipper and an LSP. Header → lane pairs → charges. The yardstick for invoice audit. |
| **Rate card template vs assignment** | An approved rate card ("template") is **cloned** per customer on assignment; the copy links back via `parent_rate_card_id`. |
| **Approval status** | A rate card's state: `draft → submitted → approved` (+ `rejected`, `revision_requested`, `pending`). |
| **Discrepancy** | A rate-vs-invoice mismatch: overcharge, undercharge, unapproved charge, exchange-rate markup, etc. Types in `discrepancy_type`. |
| **Tolerance** | The allowance before a difference counts as a discrepancy. Default **5% or $10, whichever greater**; overridable per vendor/account. |
| **Base currency / base amount** | A rate card's reporting currency; `base_currency_amount` on each charge is the figure used for roll-ups and comparison. |
| **pending_rate_card** | An invoice state (written by the validator) meaning no approved rate card exists yet for that vendor — the invoice waits and is auto-re-queued when one is approved. |
| **At risk / Buffer days** | A shipment's risk tier. Buffer = `target_delivery_date − ETA`; buffer < 0 = *delayed*, 0–7 days = *at risk*, ≥7 = *on time*. |
| **po_link_status** | How confident a shipment's PO reference is: `matched`, `unmatched` (ref not on file yet), `no_po`. |
| **Charge template** | A reusable set of charges (v2 is location-based) that can be applied to rate cards, with versioning/propagation. |
| **Markup** | A percentage/fixed uplift a partner or LSP adds when re-assigning a rate card to a customer. |
| **BYOK** (Bring Your Own Key) | An account can supply its own Gemini API key for invoice extraction (`ai_provider_api_keys`, encrypted). |
| **Manual billing** | Subscriptions are approved and activated by a super admin (`billing_provider = 'manual'`), not self-serve Stripe. |
| **Super admin** | A platform-level administrator (`super_admins` / `is_super_admin()`), gated by `AdminGuard`. |
| **Tenant family** | The kind of account a role is held on: `lsp` or `shipper` (`accounts.account_type`). Each family keeps its own role ladder, and a role from outside the family (a customer, partner, subcontractor or vendor anywhere, or a `shipper_*` role on an account typed `lsp`) ranks below every seat inside it. See `docs/business/01-accounts-rbac.md` §3 and `trz_role_rank` (`dom141`). |

---

## Technical terms

| Term | Meaning |
|------|---------|
| **RLS** (Row Level Security) | Postgres policies that isolate tenant data by `account_id`. The platform's authorization layer. |
| **Server Action** | A Next.js server-side mutation, wrapped by `enhanceAction` (Zod + auth). Lives in `_lib/server/*-actions.ts`. |
| **Route Handler** | A Next.js API endpoint (`app/api/**/route.ts`), wrapped by `enhanceRouteHandler`. |
| **Edge Function** | A Deno function on Supabase (`supabase/functions/*`) — used for Gemini extraction and email processing. |
| **Middleware / proxy.ts** | Runs per request for CSRF, session, MFA, and super-admin gating (this project's middleware file is `proxy.ts`). |
| **Admin client** | A Supabase client that bypasses RLS (`getSupabaseServerAdminClient`) — used only in crons/webhooks/admin with manual checks. |
| **Migration vs Schema** | `supabase/migrations/*.sql` is the authoritative schema (applied in order); `supabase/schemas/*.sql` is a partial mirror. |
| **Feature flag** | A Zod-validated toggle from `NEXT_PUBLIC_*` env vars (`config/feature-flags.config.ts`). |

**Related:** [Accounts & RBAC](../business/01-accounts-rbac.md) · [Rate cards](../business/02-rate-cards.md) ·
[Invoice audit](../business/03-invoice-audit.md) · [Shipments & PO](../business/04-shipments-po.md) ·
[Data model](../database/01-data-model.md)
