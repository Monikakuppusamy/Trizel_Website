-- 150 · TRZ-SEC · the domestic tables refuse a seat that belongs to an OUTSIDE party.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- THE DEFECT (P0, measured on a built database before this file)
--
-- The platform's "Invite customer" action (apps/web/app/home/[account]/customers/_lib/server/
-- customer-actions.ts) seats the role `customer` on the LSP's OWN account, and the vendor, partner
-- and subcontractor flows seat their roles the same way. For the platform tables that seat is
-- intended and in production (rate cards, invoices, analytics, the shipment views), and this file
-- does not touch it: no platform policy, no trigger on accounts_memberships, no role_permissions
-- row, and has_role_on_account means what it meant.
--
-- The domestic tables are a different matter. Every one of them carries the four-policy template
-- of isolation-convention.md section 2, whose predicate is
--
--     account_id = (select auth.uid()) or public.has_role_on_account(account_id)
--
-- and has_role_on_account answers true for ANY role, including `customer`. So a person seated as an
-- outside party on the LSP's account passed the base policy of every domestic table. The restrictive
-- gates of dom064, dom084, dom102 and dom113 (reads) and dom121 to dom130 (writes) key on a
-- permission, and the platform gives the outside roles permissions that look like finance
-- (`customer` holds invoices.view, invoices.create, invoices.approve, rate_cards.view and
-- rate_cards.approve), so those gates admitted the outside seat too.
--
-- Measured on a built database with one seat per outside role on an LSP account, before this file,
-- by migrations/tests/sec_outside_party_seat.test.sql (76 of its 108 assertions red). That is the suite as
-- it stood before dom139 added public.job_number_counters to the tenant tables (and before LFT-04 and LFT-05,
-- on the master shipment insert, were added to the suite); the table below is that measurement and has not been re-taken. Tables reached,
-- of the 49 tenant tables (49 readable, 48 insertable, 45 updatable, 43 deletable; the last two
-- columns are an UPDATE or DELETE with no WHERE, which meets the policy without the SELECT policy
-- in front of it):
--
--     role                            select  insert  update  delete  upd/no-WHERE  del/no-WHERE  any command
--     customer                            43      16      13      12            14            13           44
--     vendor                              43       7       6       6             6             6           43
--     partner                             43       4       3       3             3             3           43
--     subcontractor                       26       4       3       2             3             3           27
--     shipper_account_manager             44      18      13      14            16            17           47
--     shipper_operations_coordinator      31      14      11      11            12            13           33
--     shipper_procurement_manager         30       8       5       4             7             7           33
--     shipper_finance_controller          40       4       3       3             3             3           40
--     shipper_auditor                     40       4       3       3             3             3           40
--
-- That is every lorry receipt, booking, master shipment and driver phone number, every customer's
-- invoices and sell rates, and the power to write draft invoices, credit notes, provision entries,
-- house records and charge lines. dom_web_seat_census.test.sql item 5 recorded the premise ("NOTHING
-- ENFORCES THIS") and then asserted a vacuous zero.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- THE FIX · contain the domestic tables, do not forbid the membership
--
-- ONE helper, public.trz_outside_party_accounts() (the accounts on which the caller is an outside
-- party), its scalar form public.trz_is_outside_party(account), and ONE generated block that puts a
-- RESTRICTIVE policy per command on every tenant table:
--
--     <table>_outside_party_select   for select  using (not (account_id = any ((select trz_outside_party_accounts())::uuid[])))
--     <table>_outside_party_insert   for insert  with check (<the same expression>)
--     <table>_outside_party_update   for update  using (<the same>) with check (<the same>)
--     <table>_outside_party_delete   for delete  using (<the same>)
--
-- Restrictive policies AND onto the permissive ones, so they only take access away: a staff seat
-- (any lsp_* role, owner, member, the invoice_* roles) is evaluated exactly as before,
-- and so is the caller's own personal account. The names do not contain `_write_gate_`, so the write
-- gate census (writeGates.integration.test.ts) neither mistakes them for a gate nor lets them hide an
-- UNGATED entry; that census now ignores them by name and a separate one requires them.
--
-- WHO IS "OUTSIDE". The domestic module already has ONE answer, public.trz_outside_party_role(role)
-- (dom080): customer, vendor, partner, subcontractor and the five shipper_* roles. It is the set
-- dom061's AT-COM-017 apply-time guard names, the set trz_invite_member and trz_set_member_role
-- refuse to seat on an operator's account (ADR-013: such a party holds `owner` on ITS OWN account
-- and never a seat on the operator's), and the set dom093 refuses to bind to a driver login. This
-- file reuses it instead of writing a second list, so "outside" cannot mean two things in one
-- module; widening or narrowing it later is that one function. Two consequences are stated here:
--   · the five shipper_* roles are contained too. They are consignor-side staff of a shipper company,
--     not of the operator; rol_membership_authority and COUPLE-05 of plt_role_isolation already record
--     that shipper_account_manager is the one outside role holding a membership-admin permission and
--     that "no such seat exists on an operator's account", which this file turns from a statement
--     into a refusal. They hold their seats on SHIPPER accounts, where no domestic tenant lives.
--   · `member` is NOT contained. It is the platform's generic role, the demo seeds real operators
--     as `member`, and whether an unassigned invitee belongs inside is a business decision (the
--     dom084 census calls it outside; the invite path that hands it out is a separate defect).
-- A person holds exactly one role per account (accounts_memberships is keyed on user and account),
-- and the question is asked PER ACCOUNT: a person who is an operator at LSP A and a customer of LSP B
-- is staff on A's rows and refused on B's.
--
-- WHY THE POLICY ASKS FOR AN ARRAY ONCE AND NOT A FUNCTION PER ROW. Measured on a 200,000-row table with the
-- template policy (has_role_on_account per row): 2.05 s for a count. Adding a restrictive policy that
-- calls a per-row function, `not trz_is_outside_party(account_id)`, took it to 8.3 s, because a function
-- carrying a SET clause is never inlined and is called once per row. The same containment written as
-- `account_id = any (( select trz_outside_party_accounts() )::uuid[])` is an uncorrelated InitPlan: the
-- accounts on which the caller is an outside party are computed ONCE per statement (an index probe on the
-- caller's own memberships, a handful of rows, empty for every staff seat) and each row costs one array
-- membership test: 2.22 s. A row whose account_id is null yields null and is refused, which no table here
-- can hold (the column is not null everywhere).
--
-- WHY trz_outside_party_accounts IS SECURITY DEFINER, and why that is gated. It reads accounts_memberships,
-- whose own policies include a restrictive `restrict_mfa_accounts_memberships` (is_mfa_compliant()): as
-- SECURITY INVOKER a caller whose session fails that check would read NO membership row, the list would be
-- empty, and the containment would fail OPEN for exactly the session least trusted. As SECURITY DEFINER
-- with search_path = '' it reads the table as its owner, and what it can disclose is bounded by the body:
-- it only ever looks at rows where user_id is the caller (auth.uid()), so it answers one thing about the
-- caller's own seats, the same bound has_role_on_account and trz_has_any have. It therefore passes check f
-- of rls-coverage-audit.sql (it consults auth.uid()), and nothing is exempted. EXECUTE goes to
-- authenticated and service_role only, never PUBLIC. trz_is_outside_party(account) is the scalar form for
-- a function that needs the single question; it is SECURITY INVOKER and holds no privilege of its
-- own, it only asks the definer function.
--
-- The caller's own personal account is never in the list (`m.account_id <> auth.uid()`): a personal
-- account has no membership row and can never be an outside seat, the same first clause trz_may_see
-- carries (dom061), stated instead of left implicit.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- WHAT IS NOT CONTAINED, table by table (63 domestic tables; 50 contained, 13 listed here)
--
--   portal_booking_requests, portal_credit_notes, portal_documents, portal_invoices,
--   portal_shipment_steps, portal_shipments, portal_spend_authorisations   (7)
--     The customer portal projection. These are keyed on the CUSTOMER's own account (ADR-013), are
--     written only by the definer refresh_portal_projection, hold SELECT and nothing else for
--     authenticated, and are exactly the surface a customer principal is MEANT to read. A teammate
--     seated as `customer` on the customer's own account must keep reading them; containing them
--     would break the portal for that teammate. Nothing in them is keyed on an LSP's account (except
--     the inert self-referential demo row ADR-013 section 2.1 describes, which is still the
--     customer's own view). The census asserts that none of the seven carries a containment policy,
--     and that a `customer` seat on the customer's own account still reads them.
--
--   rpt_report_catalogue, trz_customer_field_rules, trz_domestic_roles, trz_notifiable_events,
--   trz_write_paths   (5)
--     Global reference tables with no account_id and a deliberate `using (true)` read policy: the
--     report definitions, the customer-visible field rules, the persona and role labels, the event
--     catalogue and the write-path registry. They describe the product, not a tenant, and carry no
--     row of anyone's business. Left readable, as the isolation convention (section 5) allows.
--
--   trz_mawb_write_ticket   (1)
--     No RLS and no grant to any role, on purpose (dom089): a one-transaction permit that only the
--     MAWB definer functions can open, whose absence of grants is what makes the dom090 trigger
--     unforgeable. mas_master_shipments.test.sql (MOD-07, MOD-08) and the env-tolerated census pin
--     "RLS off" for exactly this table, and no role can reach it, so there is nothing to contain.
--     Left as it is.
--
-- A command that has no permissive policy gets no containment policy either, because the command
-- is already refused to everyone by default-deny and the isolation convention (section 2) says an
-- append-only table has NO policy for the refused command at all: domain_events, invoice_receipts and
-- spend_drawdown_ledger get select and insert only; outbox and lr_documents get no delete policy
-- (the write gate census pins those absences).
--
-- BLAST RADIUS, stated. A seat holding an outside-party role (customer, vendor, partner, subcontractor, shipper_*) on a domestic
-- tenant's account loses ALL direct access to that tenant's domestic tables. Nothing in the
-- repository reads a domestic table as such a seat: the customer portal reads portal_* and the
-- definer functions (refresh_portal_projection, submit_portal_booking, portal_document_bytes), none
-- of which a policy touches, and apps/web has no route onto a domestic table. Definer functions are
-- not affected by any policy; invoker functions called by an outside seat see nothing, which is the
-- point. The domestic definer functions were probed for a gate an outside role can pass (36 callable by
-- authenticated; a gate built on trz_require_any, trz_may, has_permission or a bare has_role_on_account
-- whose permission set an outside role holds). Two were found and closed: portal_is_lsp_staff, a bare
-- has_role_on_account (dom151), and trz_persona_role_drift, which gated on members.manage through
-- trz_require_any (dom152). Every other member of that set already goes through
-- trz_require_membership_admin, which refuses an outside role first.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- RESIDUAL INVITATION PATH, NARROWED BY dom135, AND STILL NEEDING A PLATFORM DECISION
--
-- This file was first written against a platform whose invitations_update policy waived the role hierarchy
-- for every role is_cross_account_type_invitation calls cross-account, which let an outside seat holding
-- invites.manage re-role a pending invitation straight to lsp_owner. THAT PATH IS CLOSED on this tree by
-- dom135 (20260823200027): invitations_update now requires invites.manage and that the caller out-ranks or
-- equals both the current and the new role, refuses a new role that trz_outside_party_grant_refused names
-- (the dom080 set, with a shipper account's own shipper_* roles the one exemption), and refuses `owner`
-- unless the caller is the account's primary owner (trz_owner_grant_refused). There is no cross-account
-- exception any more, and the app's checkInvitationPermissions asks the same two functions. Nothing in
-- dom150 to dom152 changed for it, and this file does not depend on it.
--
-- What dom135 does NOT close, measured on a built database of this tree (a pending lsp_driver invitation
-- on an LSP account, one seat per case, every statement rolled back, no application code):
--
--   · it compares rank, not permission sets (dom135 known residual 1). A shipper_account_manager seat
--     (level 19, an outside role holding invites.manage) is refused lsp_owner, lsp_operations_manager,
--     customer and owner, and is still admitted to re-role to lsp_airport_staff and lsp_delivery_staff
--     (levels 26 and 27, both below it), and checkInvitationPermissions applies the same three tests to a
--     new invitation, so those roles and lsp_driver (level 25) are open to it by reading the code, which
--     this run did not exercise. A `member` seat (level 2, not contained here by decision) is still
--     admitted to lsp_owner, lsp_operations_manager, lsp_airport_staff and shipper_auditor, and refused
--     customer and owner (the cases run).
--   · the shipper_* exemption reads accounts.account_type (dom135 known residual 2). An operator account
--     left at the default 'shipper' is not told apart from a shipper's own account until TRZ-318's
--     backfill, so on it a shipper_* role is not refused as a new invitation role (shipper_auditor was
--     admitted in the same run).
--
-- The seat so obtained is not an outside party, so nothing in this file applies to the person who ends up
-- in it. Its reach, on PRODUCTION GRANTS (the table privileges and policies a built database has; none of
-- sec_outside_party_seat's in-transaction lifts), is below. It was measured over the 49 tenant tables that
-- existed before dom139 added public.job_number_counters (the 50th, gated on shipments.manage), so each
-- number can be one higher for a role holding that permission, select / insert / update / delete, WHERE form:
-- lsp_owner 49 / 47 / 44 / 41; lsp_operations_manager 48 / 30 / 29 / 27; lsp_driver 24 / 5 / 4 / 2;
-- lsp_airport_staff 24 / 4 / 5 / 2; lsp_delivery_staff 24 / 6 / 5 / 3. (With the census's lifts, which
-- grant field_personas its missing privileges and drop customer_tax_identities' no_hard_delete policy,
-- lsp_owner is 49 / 48 / 45 / 43.)
--
-- The domestic membership definers (trz_invite_member, trz_set_member_role, trz_account_members,
-- trz_account_invitations, trz_assignable_roles, trz_persona_role_drift) already refuse every outside
-- role. The remaining decision is the platform's: compare roles by party and by permission set, not by
-- level number alone. Until then dom150 makes an outside SEAT harmless, and dom135 bounds what an outside
-- PERSON holding invites.manage can obtain to roles at or below their own rank (an equal level is admitted).
--
-- ROLLBACK, stated because the generated reverse files do not say it. The generator reports the 189
-- containment policies as "<- NOBODY - unattributed" because they are created by a DO block it cannot
-- read. They ARE removed: the policies depend on public.trz_outside_party_accounts(), and the reverse of
-- this file drops that function with CASCADE, which drops every dependent policy (measured on a clean-room
-- build of this tree, 14 Nov 2026: 189 policies and 2 helpers before, 0 and 0 after the reverse, 189 and 2
-- after re-applying). The reverses of dom151 and
-- dom152 are fail-safe, not restores: each redefines a function an earlier file owns, so its reverse
-- cannot put the old body back and leaves the new one, whose body names only dom080 and platform
-- objects and therefore keeps working whichever order the three reverses run in (both orders verified).
--
-- COST. See the measurement above: one indexed probe per STATEMENT, about 8 percent over the template
-- policy alone on a 200,000-row scan. No new index.
-- ═════════════════════════════════════════════════════════════════════════════════════════════

create or replace function public.trz_outside_party_accounts()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  -- The accounts on which the CALLER holds a role the domestic module calls an outside party's (dom080
  -- trz_outside_party_role). The caller's own personal account is never one of them. Empty for every staff seat.
  select coalesce(array_agg(m.account_id), '{}'::uuid[])
    from public.accounts_memberships m
   where m.user_id = (select auth.uid())
     and m.account_id <> (select auth.uid())
     and public.trz_outside_party_role(m.account_role);
$$;
comment on function public.trz_outside_party_accounts() is
  'TRZ-SEC (dom150) · the accounts on which the CALLER holds a role for which trz_outside_party_role (dom080) is true: customer, vendor, partner, subcontractor or a shipper_* role (never the caller''s own personal account). The restrictive <table>_outside_party_* policies on every domestic tenant table are `not (account_id = any ((select trz_outside_party_accounts())::uuid[]))`, an InitPlan evaluated once per statement. SECURITY DEFINER so a session that fails the MFA policy on accounts_memberships cannot read an empty membership and fail open; it only ever reads the caller''s own rows. The set of roles is trz_outside_party_role''s, one place.';
revoke all on function public.trz_outside_party_accounts() from public;
grant execute on function public.trz_outside_party_accounts() to authenticated, service_role;

create or replace function public.trz_is_outside_party(p_account uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select p_account = any (public.trz_outside_party_accounts());
$$;
comment on function public.trz_is_outside_party(uuid) is
  'TRZ-SEC (dom150) · true when the CALLER is an outside party (customer, vendor, partner, subcontractor, shipper_*) on this account; the scalar form of trz_outside_party_accounts() for a function that needs the single question. The table policies use the array form, which costs one probe per statement instead of one call per row.';
revoke all on function public.trz_is_outside_party(uuid) from public;
grant execute on function public.trz_is_outside_party(uuid) to authenticated, service_role;

-- The generated block. The list is the 50 domestic tables that carry the tenant column, derived from
-- the domestic migrations (every `create table` in a _dom###_ file: 63) minus the 13 named in the
-- header; REVERSE.sql's header and the census agree on 63. A table that does not exist, has no
-- account_id or has RLS off stops the migration, so the list cannot rot silently.
do $$
declare
  v_tables constant text[] := array[
    'booking_customer_refs', 'bookings', 'charge_tax_attributes', 'credit_note_lines',
    'credit_note_number_counters', 'credit_notes', 'customer_contacts', 'customer_invoice_lines',
    'customer_invoices', 'customer_rate_cards', 'customer_rate_lines', 'customer_tax_identities',
    'devices', 'domain_events', 'domestic_rate_weight_brackets', 'drivers', 'field_personas',
    'house_records', 'invoice_lr_links', 'invoice_number_counters', 'invoice_receipts',
    'job_number_counters', 'lr_charge_lines', 'lr_cost_lines', 'lr_customer_refs', 'lr_documents', 'lr_number_sequences',
    'lr_packages', 'master_shipments', 'notification_configs', 'notification_dispatches', 'outbox',
    'partner_vendors', 'photo_upload_staging', 'pre_alerts', 'processed_operations',
    'provision_entries', 'rpt_cost_facts', 'rpt_invoice_facts', 'rpt_invoice_lr_facts',
    'rpt_po_facts', 'rpt_projection_state', 'rpt_shipment_facts', 'spend_authorisations',
    'spend_drawdown_ledger', 'tenant_config', 'transport_legs', 'trz_membership_audit', 'vehicles',
    'vendor_rates'];
  -- the one predicate, an uncorrelated InitPlan: the caller's outside-party accounts are computed once per statement
  v_pred    constant text := 'not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[]))';
  v_t       text;
  v_cmd     text;
  v_letter  "char";
  v_rel     regclass;
  v_made    int;
  v_total   int := 0;
begin
  if cardinality(v_tables) <> 50 then
    raise exception 'dom150: expected 50 tenant tables, the list holds %', cardinality(v_tables);
  end if;

  foreach v_t in array v_tables loop
    v_rel := to_regclass('public.' || quote_ident(v_t));
    if v_rel is null then
      raise exception 'dom150: public.% does not exist', v_t;
    end if;
    if not exists (select 1 from pg_attribute a
                    where a.attrelid = v_rel and a.attname = 'account_id' and a.attnum > 0 and not a.attisdropped) then
      raise exception 'dom150: public.% has no account_id, so it cannot be a tenant table', v_t;
    end if;
    if not (select c.relrowsecurity from pg_class c where c.oid = v_rel) then
      raise exception 'dom150: public.% has row level security off', v_t;
    end if;

    v_made := 0;
    foreach v_cmd in array array['select', 'insert', 'update', 'delete'] loop
      v_letter := case v_cmd when 'select' then 'r' when 'insert' then 'a' when 'update' then 'w' else 'd' end;
      -- only a command somebody can perform at all; an absent policy is default-deny and stays absent
      if exists (select 1 from pg_policy p
                  where p.polrelid = v_rel and p.polpermissive and p.polcmd in (v_letter, '*')) then
        if exists (select 1 from pg_policy p where p.polrelid = v_rel and p.polname = v_t || '_outside_party_' || v_cmd) then
          execute format('drop policy %I on public.%I', v_t || '_outside_party_' || v_cmd, v_t);   -- re-running replaces, never duplicates
        end if;
        execute case v_cmd
          when 'insert' then format(
            'create policy %I on public.%I as restrictive for insert to authenticated with check (%s)',
            v_t || '_outside_party_insert', v_t, v_pred)
          when 'update' then format(
            'create policy %I on public.%I as restrictive for update to authenticated using (%s) with check (%s)',
            v_t || '_outside_party_update', v_t, v_pred, v_pred)
          else format(
            'create policy %I on public.%I as restrictive for %s to authenticated using (%s)',
            v_t || '_outside_party_' || v_cmd, v_t, v_cmd, v_pred)
        end;
        v_made := v_made + 1;
      end if;
    end loop;

    if v_made = 0 then
      raise exception 'dom150: public.% has no permissive policy for any command, so nothing was contained', v_t;
    end if;
    v_total := v_total + v_made;
  end loop;

  raise notice 'dom150: % containment policies on % tables', v_total, cardinality(v_tables);
end $$;
