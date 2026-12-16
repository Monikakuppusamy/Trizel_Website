-- =====================================================================================================================
-- public.vendor_relationships is read by the staff of its two parties (TRZ-563, ADR-021 decision D9)
--
-- THE RULE. A vendor relationship joins a shipper (shipper_account_id) and its vendor (vendor_account_id, an LSP company
-- or a person's own personal account). It is read by a caller who is one of the two parties' OWN, by the platform's own
-- test public.trz_holds_seat_on(caller, account, kind) (dom182): the account is the caller's personal account, or the
-- caller is its primary owner, or the caller holds a seat there in a role inside the account's family (dom141: not
-- customer, vendor, partner or subcontractor, and not a shipper_* role on an LSP). It counts a shipper_* seat only on
-- a company that does not act as an LSP anywhere, because an LSP made by create_team_account may still be typed
-- 'shipper', and on an LSP a shipper_* seat is a customer's guest seat. That matters on both sides: an LSP is the shipper
-- party of a relationship with its own vendors.
--
-- The two sides are asked through caller-scoped wrappers, because trz_holds_seat_on takes any user and is granted to no
-- signed-in role:
--   * the vendor's own: public.trz_caller_is_vendor_of(vendor_account_id), from dom182, which its UPDATE policy already
--     uses;
--   * the shipper's own: public.trz_caller_is_shipper_of(shipper_account_id), added here, its twin.
-- Both are SECURITY DEFINER, so the policy reads no table as the caller. It must not: public.accounts has a read policy
-- (accounts_read_via_relationships) that reads vendor_relationships, so a test here that read accounts as the caller,
-- as trz_outside_role_on_account does, would recurse until the stack runs out. Both ask about auth.uid() only, so
-- neither is an ungated definer function in the RLS coverage audit (check f).
--
-- A VENDOR ON ITS PERSONAL ACCOUNT reads its relationship on the same terms as before this change: while it holds a
-- seat on the shipper, or a membership row on its personal account (the old vendor_view admitted any membership on the
-- vendor account). Its vendor seat is what creates the relationship (create_vendor_relationship_on_membership), and the
-- row outlives the seat. Policies elsewhere read vendor_relationships as the caller and admit "an active vendor through
-- the caller's personal account": can_upload_rate_cards_to and the rate card insert and update policies. Two decided
-- behaviours rest on the old terms, and this keeps both:
--   * Sai decided on 17 Nov 2026 that an uploader whose seat has ended may not write (rate-card-uploads.test.sql RU-45);
--     a plain personal-account clause would let that vendor write again;
--   * a personal vendor with a membership row on its own account submits and uploads on its relationship without a
--     seat on the shipper (rate-card-approval-columns-guard.test.sql RG-L6a, RG-J8).
-- Whether a personal vendor should keep its relationship after its seat ends is a product question this file does not
-- answer. A vendor company's own staff read its relationships whatever seats they hold on the shipper.
--
-- A guest seat (customer, vendor, partner, subcontractor) on either party is therefore not a way to read the party's
-- relationships. What a guest portal may read on the host is ADR-021 (PR #506) decision D9, which is open; until it is
-- decided the answer is nothing through the seat. A vendor still reads its own relationship with a shipper on whose
-- account it holds a vendor seat: through its own company or personal account, which is the vendor party itself.
--
-- WHAT CHANGES.
--   1. vendor_relationships_vendor_view (SELECT, any seat on the vendor account) goes: a customer seat on an LSP read
--      every relationship that LSP has with its shippers.
--   2. vendor_relationships_shipper_all (ALL, any seat on the shipper account) is split. Its INSERT, UPDATE and DELETE
--      halves are re-created with the same expression, unchanged, as vendor_relationships_shipper_insert, _update and
--      _delete. Its SELECT half goes: a vendor seat on a shipper read the shipper's relationships with every other
--      vendor. dom182's three restrictive guest_vendor policies on the writes are not touched.
--   3. vendor_relationships_select replaces both read paths with the rule above.
--
-- WRITES. The write expressions are the ones 20250108121001 wrote. Postgres also applies the SELECT policies to the rows
-- an UPDATE or DELETE finds, so a write now also needs the row to be readable under the rule above. The writers the app
-- has are the shipper's staff (vendors list, invitations) and the vendor itself (onboarding, profile), and both read the
-- row under the rule. dom182 already refuses a guest seat's INSERT and DELETE, and its UPDATE unless the caller is the
-- relationship's vendor (trz_caller_is_vendor_of, the same test as the vendor side here).
--
-- READS THROUGH OTHER TABLES. Twenty policies on other tables (rate cards and their children, rate card approvals and
-- comments, invoice comments, po_shipment_links, accounts) and eight invoker views read vendor_relationships as the
-- caller. For a staff seat and for a vendor's own company nothing changes, because they read the same rows as before.
-- A guest seat no longer reaches, through those, a relationship of the party it is seated on that is not its own.
--
-- The wrappers say `(select auth.uid())`, as dom182's does, so it is evaluated once per call.
--
-- TESTS: domestic/migrations/tests/plt_vendor_relationship_read_rule.test.sql
-- ROLLBACK: docs/migrations-rollback/20261127190500_vendor_relationships_read_by_own_staff.down.sql
-- =====================================================================================================================

drop policy if exists vendor_relationships_vendor_view on public.vendor_relationships;
drop policy if exists vendor_relationships_shipper_all on public.vendor_relationships;

create or replace function public.trz_caller_is_shipper_of(p_shipper_account uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.trz_holds_seat_on((select auth.uid()), p_shipper_account, 'shipper');
$$;

revoke all on function public.trz_caller_is_shipper_of(uuid) from public, anon, authenticated;
grant execute on function public.trz_caller_is_shipper_of(uuid) to authenticated, service_role;

comment on function public.trz_caller_is_shipper_of(uuid) is
  'TRZ-563: the caller is this shipper account''s own (trz_holds_seat_on, shipper kind): its personal account, its primary owner, or a seat in a role inside its family. About the caller only; the twin of trz_caller_is_vendor_of (dom182), used by vendor_relationships_select.';

drop policy if exists vendor_relationships_select on public.vendor_relationships;
create policy vendor_relationships_select on public.vendor_relationships
  for select to authenticated
  using (
    public.trz_caller_is_shipper_of(shipper_account_id)
    or (
      public.trz_caller_is_vendor_of(vendor_account_id)
      -- a vendor on its personal account: as before this change, while it holds a seat on the shipper or a membership
      -- row on its personal account (see the header)
      and (vendor_account_id <> (select auth.uid())
           or public.has_role_on_account(shipper_account_id)
           or public.has_role_on_account(vendor_account_id))
    )
  );

comment on policy vendor_relationships_select on public.vendor_relationships is
  'TRZ-563 / ADR-021 D9. A vendor relationship is read by the shipper''s own (trz_caller_is_shipper_of) and the vendor''s own (trz_caller_is_vendor_of, dom182): the party''s personal account, its primary owner, or a seat in a role inside its family; a vendor on its personal account only while it holds a seat on the shipper or a membership row on its personal account, as before. A guest seat on either party is not a read path; what a guest portal may read on the host is ADR-021 (PR #506) decision D9, open.';

-- The write halves of vendor_relationships_shipper_all, as 20250108121001 wrote them.
drop policy if exists vendor_relationships_shipper_insert on public.vendor_relationships;
create policy vendor_relationships_shipper_insert on public.vendor_relationships
  for insert to authenticated
  with check (
    shipper_account_id in (
      select account_id from public.accounts_memberships
      where user_id = (select auth.uid())
    )
  );

drop policy if exists vendor_relationships_shipper_update on public.vendor_relationships;
create policy vendor_relationships_shipper_update on public.vendor_relationships
  for update to authenticated
  using (
    shipper_account_id in (
      select account_id from public.accounts_memberships
      where user_id = (select auth.uid())
    )
  )
  with check (
    shipper_account_id in (
      select account_id from public.accounts_memberships
      where user_id = (select auth.uid())
    )
  );

drop policy if exists vendor_relationships_shipper_delete on public.vendor_relationships;
create policy vendor_relationships_shipper_delete on public.vendor_relationships
  for delete to authenticated
  using (
    shipper_account_id in (
      select account_id from public.accounts_memberships
      where user_id = (select auth.uid())
    )
  );
