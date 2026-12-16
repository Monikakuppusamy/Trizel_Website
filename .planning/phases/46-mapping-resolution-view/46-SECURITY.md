---
phase: 46
slug: mapping-resolution-view
status: verified
threats_open: 0
asvs_level: 1
created: 2026-05-03
---

# Phase 46 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail for the manual PO-to-Shipment Mapping/Resolution View.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Browser → Next server action | Authenticated shipper user submits a PO/shipment pairing from the unmatched-pos table | `{ accountId, shipmentId, purchaseOrderId }` UUIDs (tenant-scoped FKs) |
| Next server action → Postgres RPC | `resolvePoMapping` invokes `public.resolve_po_mapping` SECURITY DEFINER function | Same UUID payload, executed under `auth.uid()` JWT context |
| Postgres SECURITY DEFINER fn → tables | RPC bypasses RLS to atomically UPDATE shipments + INSERT junction | `shipments.po_link_status`, `raw_po_reference`, `po_shipment_links` row |
| Browser → PO autocomplete RPC | Shipper queries active POs while constructing a mapping | PO `id`, `po_number`, vendor refs (RLS-gated by `purchase_orders.view`) |
| Nav config → route | Left-nav advertises `/unmatched-pos` only to shipper accounts | Route href string (defense-in-depth; page-level guard is the load-bearing check) |

---

## Threat Register

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-46-01 | Elevation of Privilege | `resolve_po_mapping` SECURITY DEFINER | mitigate | First executable statement after `begin` is `if not public.has_permission(auth.uid(), p_account_id, 'shipments.manage'::public.app_permissions) then raise exception 'Access denied: shipments.manage required';` — verified `schemas/80-resolve-po-mapping.sql:29` | closed |
| T-46-02 | Tampering / Cross-tenant write | `resolve_po_mapping` UPDATE | mitigate | UPDATE filters `id = p_shipment_id AND account_id = p_account_id` (`schemas/80-…sql:79`); preceding lookup raises if `v_shipment_account <> p_account_id` (line 43) | closed |
| T-46-03 | Information Disclosure | RPC error text distinguishes "not found" vs "wrong account" | accept | Error branches only reachable after `shipments.manage` gate; admin-tooling acceptable. See Accepted Risks. | closed |
| T-46-04 | Tampering | Stale/closed PO target | mitigate | `if v_po_status = 'closed' then raise exception` at `schemas/80-…sql:66` (uses `status::text` cast — confirmed correct column post-46-07 fix) | closed |
| T-46-05 | Repudiation | No audit row for resolution write | accept | Out of scope for v1.12 per RESEARCH #7. See Accepted Risks. | closed |
| T-46-06 | Tampering | Duplicate junction rows from double-click | mitigate | `on conflict (purchase_order_id, shipment_id) do nothing` at `schemas/80-…sql:86` | closed |
| T-46-07 | Operational | Wrong-env `db push` | mitigate | User-run policy enforced; 46-02 SUMMARY confirms Dev push only, QA/Prod deferred per `project_supabase_envs.md` | closed |
| T-46-08 | Tampering | Untrusted client input → RPC | mitigate | `ResolvePoMappingSchema = z.object({ accountId/shipmentId/purchaseOrderId: z.string().uuid() })` (`_lib/schemas/mapping.schema.ts:4-6`); `enhanceAction({ auth: true, schema: ResolvePoMappingSchema })` (`mapping-actions.ts:59`) | closed |
| T-46-09 | Information Disclosure | RPC error bubbles to client | accept | Internal admin tooling, project convention; toast surfaces error message. See Accepted Risks. | closed |
| T-46-10 | Elevation of Privilege | Direct URL by non-shipper | mitigate | `if (workspace.account.account_type !== 'shipper') notFound();` at `unmatched-pos/page.tsx:22-23` (first executable branch after workspace load) | closed |
| T-46-11 | Tampering | Client submits null/free-text PO | mitigate | Confirm `disabled={!selected || isPending}` at `unmatched-pos-table.tsx:165,203`; `selectedPoByRow` filtered to non-null poId; server-side schema rejects non-UUID | closed |
| T-46-12 | Tampering | Free-text PO bypass via combobox | mitigate | `mappingMode` prop hides free-text fallback (`po-autocomplete-combobox.tsx:35,44,123` — `{!mappingMode && search.length >= 2 && (…fallback…)}`); table passes `mappingMode` (line 187) | closed |
| T-46-13 | Information Disclosure | Nav exposes route to non-shippers | accept | Defense-in-depth only — page-level guard (T-46-10) is load-bearing. See Accepted Risks. | closed |
| T-46-14 | Information Disclosure | Nav entry duplication | mitigate | Single insertion in `getShipperRoutes` (`team-account-navigation-enhanced.config.tsx:31,86`); not present in LSP/Customer/Vendor/Partner getters; grep confirms exactly 1 occurrence | closed |
| T-46-15 | Regression | Permission-gate could regress silently | mitigate | PgTAP assertion 1 (`tests/resolve-po-mapping.test.sql:182`) — `throws_ok(... 'Access denied: shipments.manage required')` | closed |
| T-46-16 | Regression | Atomicity / state invariants | mitigate | PgTAP assertions 3-7 cover lives_ok + post-state `(matched, po_number, raw_po_reference IS NULL)` + junction count idempotency | closed |
| T-46-17 | Regression | Cross-tenant isolation | mitigate | PgTAP assertions 11-12 — alice rejected at perm gate AND at validation gate when crossing accounts (Account A → Account B) | closed |
| T-46-18 | Cross-tenant disclosure | New `purchase_orders.view` grants leak across accounts | mitigate | RLS policy on `purchase_orders` still gates by account; PgTAP `po-shipper-role-rls.test.sql` assertions #2 and #4 (RLS isolation) PASS — the new grants do not introduce cross-account leakage | closed |
| T-46-19 | Privilege creep | `purchase_orders.manage` granted broadly | accept | Only `shipper_procurement_manager` receives `manage` (canonical PO-creation role); other 4 shipper roles + customer get `view` only. See Accepted Risks. | closed |
| T-46-20 | Migration safety | Re-run breaks role_permissions | mitigate | All 7 grants use `ON CONFLICT (role, permission) DO NOTHING` (`schemas/75-…sql:78,86,92,98,103` + migration body) — idempotent across Dev/QA/Prod | closed |
| T-46-21 | Repudiation | No audit on permission seed | accept | Config table; standard practice. See Accepted Risks. | closed |
| T-46-22 | Information Disclosure | RPC failure error swallowed in mappingMode | mitigate | `console.error('PoAutocompleteCombobox: search failed in mappingMode', err)` at `po-autocomplete-combobox.tsx:75` retains debugging signal even when toast suppressed | closed |
| T-46-23 | Reliability | Silent mode masks real bugs | accept | Plan 46-08 fixes the underlying `searchActivePurchaseOrders` RLS bug at the root; 46-09 is defense-in-depth UX contract. See Accepted Risks. | closed |
| T-46-24 | Regression | Silent-mode contract could regress | mitigate | Vitest contract test in `__tests__/po-autocomplete-combobox.test.tsx` covers both branches (mappingMode=true → no toast; default → toast.error fires) — 5/5 passing per 46-09 SUMMARY | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-46-03 | T-46-03 | RPC error text distinguishes "not found" vs "wrong account". Reachable only after `shipments.manage` gate, so the caller is already an authorized in-tenant operator. Distinct messages aid legitimate troubleshooting. | Phase 46 plan author | 2026-05-03 |
| AR-46-05 | T-46-05 | Audit-row insert deferred from v1.12 per RESEARCH #7. `po_shipment_links` already records actor via tracking trigger; full audit log is a future enhancement. | Phase 46 plan author | 2026-05-03 |
| AR-46-09 | T-46-09 | RPC error bubbling matches existing project convention (`po-actions.ts`). The mapping/resolution view is internal admin tooling; surfacing the underlying RAISE EXCEPTION text in a toast is acceptable for the operator persona. | Phase 46 plan author | 2026-05-03 |
| AR-46-13 | T-46-13 | Nav scoping is defense-in-depth. The load-bearing control is the page-level `account_type !== 'shipper' → notFound()` guard (T-46-10). Failing to scope the nav would only hide/show a link, not grant access. | Phase 46 plan author | 2026-05-03 |
| AR-46-19 | T-46-19 | Granting `purchase_orders.manage` only to `shipper_procurement_manager` matches the documented org model — procurement is the canonical PO-creation role. Other 4 shipper roles + `customer` receive `view` only. Reviewed and approved during 46-08 planning. | Phase 46 plan author | 2026-05-03 |
| AR-46-21 | T-46-21 | `role_permissions` is a configuration table seeded via migrations; changes are tracked in git history. Adding an audit log for static seeded grants is disproportionate. | Phase 46 plan author | 2026-05-03 |
| AR-46-23 | T-46-23 | The silent-empty-state UX in mappingMode is a deliberate UX contract (D-12). Plan 46-08 already addresses the root-cause RLS bug at the data layer; 46-09 is structural defense-in-depth so future transient failures (network/server) do not break the UX contract. `console.error` retains observability. | Phase 46 plan author | 2026-05-03 |

*Accepted risks do not resurface in future audit runs.*

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-05-03 | 24 | 24 | 0 | gsd-security-auditor (Claude Opus 4.7) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer) — 18 mitigate, 6 accept, 0 transfer
- [x] Accepted risks documented in Accepted Risks Log (7 entries)
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-05-03
