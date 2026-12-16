-- 151 · TRZ-SEC · "staff of this LSP" in the portal functions no longer includes an outside party.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- THE GAP dom150 LEFT. dom150 puts a restrictive policy on every domestic TENANT table, and a policy
-- does not govern a SECURITY DEFINER function. Three portal functions decide "is the caller staff of
-- this LSP" through public.portal_is_lsp_staff (dom033), which is
--
--     select coalesce(public.has_role_on_account(p_lsp_account_id), false)
--
-- and has_role_on_account answers true for ANY role, a seat seated as `customer` on the LSP's own
-- account included. Measured after dom150, with a `customer` seat on an LSP account:
--
--     select public.refresh_portal_projection_for_lsp(<the LSP's account>)       -- succeeded
--
-- and it returns, for EVERY customer of that LSP, the customer code, the customer_relationship_id and
-- the counts of invoices, credit notes, shipments, booking requests and spend authorisations. That is
-- the customer list of the LSP, with its volumes, handed to one of those customers. The same gate
-- admits the seat to rebuild any customer's projection (refresh_portal_projection) and to open the
-- bytes of any customer's document by id (portal_document_bytes, after the id is known).
--
-- THE FIX is the gate, not the three callers: portal_is_lsp_staff now also refuses a caller whose seat
-- on that account is one of the roles public.trz_outside_party_role (dom080) names. Its signature,
-- volatility, SECURITY INVOKER and search_path are unchanged, so nothing that calls it is edited, and
-- what it answers for every staff seat is exactly what it answered.
--
-- WHY IT USES has_role_on_account(account, role) AND NOT dom150's helper. The first draft called
-- public.trz_is_outside_party, and then the two reverse orders both broke: dom151's per-file reverse
-- cannot restore an earlier file's function body (the generator treats a redefinition as "alters, does
-- not own"), so reversing dom150 afterwards dropped a function this body called and every LSP
-- operator lost refresh_portal_projection_for_lsp. This body names only objects that outlive dom150:
-- dom080's trz_outside_party_role, public.roles, and the platform's has_role_on_account with its
-- optional role argument (a person holds exactly one role per account, so "holds an outside role here"
-- is "holds this role here" for some outside role). It runs only in the three portal functions, once
-- per call, so asking once per role (25) costs nothing that matters.
--
-- WHAT STAYS EXACTLY AS IT WAS, and is asserted by sec_outside_party_seat.test.sql: the customer
-- PRINCIPAL (a role on the customer's OWN account) refreshes its own projection and opens its own
-- documents, because those functions test that first through portal_customer_relationships(), a
-- different question from this one; the LSP's own operators refresh and read as before.
-- ═════════════════════════════════════════════════════════════════════════════════════════════

create or replace function public.portal_is_lsp_staff(p_lsp_account_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce(public.has_role_on_account(p_lsp_account_id), false)
     and not exists (select 1
                       from public.roles r
                      where public.trz_outside_party_role(r.name)
                        and public.has_role_on_account(p_lsp_account_id, r.name))
$$;
comment on function public.portal_is_lsp_staff(uuid) is
  'True when the caller holds a role on the LSP account that is not an outside party''s (dom151: a customer, vendor, partner, subcontractor or shipper_* seat on the LSP account, as public.trz_outside_party_role names them, is not staff). Names only dom080 and platform objects, so it survives the reverse of dom150. The only path by which someone other than the customer may refresh a customer projection.';
