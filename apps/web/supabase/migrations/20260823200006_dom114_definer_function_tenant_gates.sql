-- 114 · TRZ-PLT · AT-PLT-014 follow-on · three SECURITY DEFINER functions that asked nothing.
--
-- dom113 closed one of these doors (trz_fleet_identity_drift) and said why a definer function that
-- forgets its own gate is a hole with a nice name. Reading every remaining domestic SECURITY
-- DEFINER function granted to `authenticated` found three more of exactly that shape: executable by
-- any signed-in session, no permission check, no tenant filter. Verified 13 Oct 2026 by reading the
-- bodies, and for the first and the third by CALLING them as an ordinary tenant member.
--
--   1 public.trz_persona_role_drift()                  dom062 · every tenant's handset identities
--   2 public.trz_config_actor(p_user)                  dom075 · a display name for ANY user id
--   3 public.trz_customer_dependents(p_account, p_customer)
--                                                      dom085 · counts for ANY account's customer
--
-- A FOURTH function is re-defined and is NOT one of the holes: public.trz_customer_detail (dom087)
-- is SECURITY INVOKER and correctly gated, and it is changed only because it reads number 3. See
-- section 4.
--
-- NONE of them returns a credential, which is why they survived dom113's sweep: that file was
-- looking for money columns and password hashes. What these return is WHO WORKS WHERE, WHAT THEY ARE
-- CALLED and HOW MUCH HAS BEEN BILLED TO WHOM, for every tenant on the database, and the third one
-- answers about a customer uuid the caller has no relationship with at all.
--
-- ── 1 · trz_persona_role_drift() · THE CENSUS ACROSS EVERY TENANT ────────────────────────────
-- Returns account_id, user_id, display_name, persona, account_role, accepted and problem for every
-- active field persona whose authorisation does not rest on a platform role. Called with no
-- argument, because it HAS no argument, it reports every tenant: the seeded driver `ravi` reading
-- it gets the misconfigured seats of every operator on the database, by name, with the role each
-- one holds. The identity census dom113 closed embedded a phone number in its text and that made
-- it obviously a credential leak; this one is the same census of the same people without the phone
-- number, which is a disclosure of an operator's staffing and not of its passwords. It is still not
-- a driver's to read.
--
-- THE GATE IS dom113's, to the letter, because the discrimination it draws is the one that matters
-- and it has already been argued once. An END-USER session must name an account and hold a
-- permission on it; a session with NO end user (the owner of the database, a migration, a seed,
-- service_role) is not asked, which is how scripts/seed-demo-rol.sql, seed-demo-plt.sql and
-- seed-demo-flt.sql each assert the invariant "this census is empty" across the whole database
-- after seeding, and how the operator of the database can still ask the question the census exists
-- to answer. "End user" is NOT just "auth.uid() is not null": PostgREST serves an ANONYMOUS request
-- with a role claim and no sub, so a session also counts as one when the database role it arrived
-- under is anon or authenticated. current_setting('role') is what SET ROLE leaves behind and,
-- unlike current_user, it is not replaced inside a SECURITY DEFINER body.
--
-- THE PERMISSION IS trz_membership_admin_permissions() (members.manage | roles.manage), not the
-- fleet pair dom113 used. This census is about the persona-role BINDING: dom080 named that helper
-- for people management, dom081's trz_set_member_role is the write path that clears or creates
-- drift, and rol_membership_authority.test.sql is the suite that owns the behaviour. A seat that may
-- re-seat a colleague is the seat that may read which colleagues are mis-seated.
--
-- THE SIGNATURE CHANGES, AND THE OLD ONE IS DROPPED FIRST. `create or replace function
-- trz_persona_role_drift(p_account uuid default null)` does not re-define trz_persona_role_drift():
-- postgres identifies a function by its argument types, so it would create a SECOND function beside
-- the first and every existing zero-argument call would then fail with `is not unique`. That is the
-- defect scripts/check-stale-redefinition.py section 3 exists to catch and dom112 is the precedent
-- for avoiding. The drop below cuts it. A zero-argument CALL still resolves, to the new function
-- with p_account defaulted, which is what keeps the three seeds and two pgTAP suites working
-- unchanged.
--
-- ITS CALLERS WERE READ BEFORE THE GATE WAS WRITTEN, which is where the one real breakage was:
--   packages/demo-api/routes/plt.ts     GET /plt/whoami asked the ALL-TENANT census and filtered
--                                      by account in the client, for EVERY seat including a
--                                      driver. Changed below the line: it now asks the database
--                                      whether the caller holds the census permission and reports
--                                      `null` when it may not ask, because "you may not ask" and
--                                      "there is no drift" are different answers and returning []
--                                      for both hides one of them (the rule routes/cus.ts states
--                                      for its DELETE). pltNegativePaths asserted [] once per seat,
--                                      which was the same account-wide question asked six times;
--                                      it now asserts the census from the seat that may ask it, and
--                                      the refusal from the five that may not.
--   migrations/tests/plt_persona_role_binding.test.sql   DRIFT-01..05 run after `set local role
--                                      postgres` and before this file's first authenticate_as, so
--                                      auth.uid() is null, the session has no end user and the
--                                      zero-argument call is unchanged.
--   migrations/tests/rol_membership_authority.test.sql   PSN-03 runs after `set local role
--                                      postgres` BUT after authenticate_as('rl_mgmt'), and
--                                      `set local role` does not clear request.jwt.claims, so
--                                      auth.uid() is still set and the session IS an end user. It
--                                      now names the account it was already filtering on. rl_mgmt
--                                      is lsp_management, which holds members.manage and
--                                      roles.manage (dom061), so it is the real call rather than a
--                                      test-only escape.
--   packages/domain/tests/rolNegativePaths.integration.test.ts   asks over a direct pg connection
--                                      with no JWT claims: no end user, unchanged.
--   scripts/seed-demo-{rol,plt,flt}.sql   psql as the owner: no end user, unchanged.
--
-- ── 2 · trz_config_actor(p_user) · A NAME FOR ANY UUID ───────────────────────────────────────
-- Returns the personal account name for a user id, falling back to their field persona's display
-- name. Any signed-in session could ask it about any user on the database. A uuid has to be known
-- for that to be worth anything, and uuids are not secrets: they are returned by this very surface
-- as tenant_config.updated_by, they are in every /rol member listing, and they are the primary keys
-- of a platform whose tables several lanes read. So this is a name oracle keyed on a value the
-- product hands out, and the names are the real names of another operator's staff.
--
-- THE GATE HAS TO BE SHAPED DIFFERENTLY FROM THE OTHER TWO, because the function takes no account.
-- Adding one would change its signature, break both call sites and start a second overload, for no
-- gain: the question "who is this uuid" is not an account-scoped question, it is a question about
-- whether the CALLER is entitled to be told. So the rule is the smallest one that makes the shipped
-- surface work and refuses everything else:
--
--     an end-user session may name p_user only if it holds tenant_settings.manage on an account
--     that p_user BELONGS TO or has CONFIGURED.
--
-- Both halves carry load. The membership half is what trz_set_tenant_config needs: it evaluates
-- trz_config_actor(t.updated_by) in a RETURNING list, and on a FIRST write of a key a sub-select
-- there cannot see the row the same command just inserted, so the authorship half alone would
-- refuse the writer their own name. The caller holds tenant_settings.manage on p_account and is
-- therefore a member of it, so the membership half answers. The authorship half is what
-- trz_tenant_settings needs for a writer who has since LEFT the account: the row still carries
-- their uuid, the screen still has to put a name beside it, and without this half the whole
-- configuration screen would raise 42501 over one departed colleague.
--
-- IT RAISES RATHER THAN RETURNING NULL, and that is the decision in this section worth arguing
-- with. NULL is already taken: dom075 defines it as "a write with no auth.uid()", which the screen
-- renders as "system". Handing NULL to a caller who may not ask would tell them a specific lie
-- about who made a change, rather than that they may not know.
--
-- NO PERSONAL-ACCOUNT CLAUSE, deliberately. dom061 records that trz_may_see exists because a
-- Makerkit personal account has no membership row, and several suites use one as the tenant. Both
-- callers of this function ask trz_has_any, not trz_may_see, so a personal-account tenant is
-- already refused the configuration surface entirely and can never reach this function. Adding the
-- clause would be defensive code for a path that does not exist; if dom077 ever moves to
-- trz_may_see, this has to move with it, and plt_definer_gates.test.sql CFGP-01 pins the coupling.
--
-- ── 3 · trz_customer_dependents(p_account, p_customer) · ANY ACCOUNT, ANY CUSTOMER ───────────
-- Returns jsonb counts of shipments, invoices, credit notes, bookings and provision entries, plus
-- the five relations that would cascade. Both arguments are supplied by the caller and neither was
-- checked, so a driver of one tenant could count another tenant's billing against a customer uuid,
-- and the counts are a usable oracle: whether a tenant bills a particular customer at all, how many
-- invoices it has issued it, whether a credit note was ever raised against it.
--
-- dom085's own header is the reason the body itself cannot be narrowed: it is DEFINER precisely so
-- that the trigger and the screen get the TRUE count rather than the caller's RLS-filtered view of
-- it, "a caller whose RLS hides invoices from it would otherwise be told the customer is erasable
-- when it is not". So the fix is a gate in front of the true count, not a filter inside it.
--
-- THE PERMISSION IS customers.manage ALONE, which is what the delete path asks: routes/cus.ts,
-- DELETE /cus/customers/:id, CUSTOMER_WRITE. Founder's ruling, 13 Oct 2026, taken after this file
-- first shipped the wider customers.view | customers.manage set on the ground that manage-only
-- would deny a working screen. It does deny it, so SECTION 4 CHANGES THE SCREEN rather than
-- widening the gate. The reasoning for the narrow set is the stronger one: the counts are the
-- erasure question, erasure is a customers.manage act, and a seat that can never delete a customer
-- has no need of the list of what would stand in the way.
--
-- Its three callers, and what each needs:
--   trz_customer_no_hard_delete  (dom085, definer BEFORE DELETE trigger). NO CHANGE. An
--                                `authenticated` session's DELETE matches zero rows under dom085's
--                                own `using (false)` policy, so the trigger never fires for one; it
--                                fires for service_role, the owner and a migration, which have no
--                                end user. The one place it fires WITH claims set is
--                                cus_customer_master.test.sql, after authenticate_as('cus_owner'),
--                                and `owner` holds customers.manage (dom061).
--   trz_set_customer_status      (dom088, invoker). NO CHANGE: it already requires
--                                customers.manage before returning what is `kept`.
--   trz_customer_detail          (dom087, invoker). RE-DEFINED IN SECTION 4, because it gates
--                                itself on view-OR-manage and then calls this function
--                                unconditionally. Left alone, a view-only seat opening a customer
--                                would get 42501 from a screen it is entitled to read.
--
-- ── WHAT THIS DELIBERATELY DOES NOT DO ───────────────────────────────────────────────────────
-- * It does not add the CENSUS that would have found these three without a person reading 125
--   function bodies: "every domestic SECURITY DEFINER function executable by authenticated, with
--   whether its body mentions a gate". Nothing in the repository asks that question today, which is
--   why dom113 closed one of these four doors and left three. It is a gate of its own, in
--   rls-coverage-audit.sql or beside pltNegativePaths' relation census, and it belongs in its own
--   file rather than bolted onto three fixes.
-- * It does not touch the platform layer. Several platform functions are definer and granted to
--   authenticated; they are Malvin's and already applied, and a domestic migration changing one is
--   how a merge becomes a production incident.
-- * It does not change what any of the three functions RETURNS to a caller that is entitled to it.
--   Every body below is the one its own migration shipped, with a gate in front and, for the first,
--   one `where` clause for the account it is now given.
-- * It DOES change what the customer detail screen shows a seat holding customers.view and not
--   customers.manage: the erasure block goes. That is a deliberate product change and the founder's
--   call, not a side effect, and it is the whole of section 4. Nothing else on that page moves: the
--   master record, the GST identity, the contacts and the invoiceable verdict are untouched.
--
-- ── ROLLING IT BACK BY HAND ──────────────────────────────────────────────────────────────────
-- This file only re-defines functions earlier migrations own, so scripts/generate-reverse.py gives
-- it a declared no-op per-file reverse (the same as dom097's and dom113's): the generator attributes
-- an object to the first file that CREATES it, and dom062, dom075 and dom085 create these three. The
-- combined REVERSE.sql does cover it, because it drops every public.trz_persona_role_drift whatever
-- its signature along with the rest. To take this file back ALONE:
--
--     drop function if exists public.trz_persona_role_drift(uuid);
--     -- then re-run dom062's create, comment, revoke and grant for the ZERO-argument form,
--     -- dom075's for trz_config_actor(uuid), dom085's for trz_customer_dependents(uuid, uuid) and
--     -- dom087's for trz_customer_detail(uuid, uuid), and revert routes/plt.ts to the unfiltered
--     -- census and Customers.tsx to the unguarded history block.
--
-- Re-create trz_customer_detail from dom087 BEFORE or with trz_customer_dependents, never after: a
-- detail function that asks for the dependents unconditionally against a still-gated counts
-- function is the 42501 on a view-only seat's screen that section 4 exists to prevent.
--
-- Doing it in the other order leaves both signatures present and every zero-argument call
-- ambiguous, so drop first and on purpose.

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 1 · public.trz_persona_role_drift
-- ═════════════════════════════════════════════════════════════════════════════════════════════

-- The zero-argument signature goes so that the one below REPLACES it instead of sitting beside it.
-- See the header: two overloads, one of them with a defaulted parameter, make every existing call
-- ambiguous rather than failing to apply.
drop function if exists public.trz_persona_role_drift();

create or replace function public.trz_persona_role_drift(p_account uuid default null)
returns table (
  account_id   uuid,
  user_id      uuid,
  display_name text,
  persona      public.field_persona,
  account_role text,
  accepted     public.field_persona[],
  problem      text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    if p_account is null then
      raise exception using
        errcode = '42501',
        message = 'Name an account: the persona-role census across every tenant is not available to a signed-in session.';
    end if;
    perform public.trz_require_any(p_account, public.trz_membership_admin_permissions(),
                                   'read the persona-role census');
  end if;
  -- dom062's body, unchanged except for the p_account filter the signature now carries and TWO
  -- CASTS. dom062 was `language sql`, where the function's declared result type coerces the body's
  -- output; plpgsql's RETURN QUERY does not coerce, it requires the types to match, and
  -- accounts_memberships.account_role is varchar(50) (20221215192558_schema.sql) against a declared
  -- text. Without the cast every caller gets `structure of query does not match function result
  -- type` at RUN time, not at create time, so nothing about applying the migration would show it.
  -- Found by the clean room: it took down this file's own suite, plt_persona_role_binding,
  -- rol_membership_authority and all three demo seeds at once.
  return query
  select fp.account_id, fp.user_id, fp.display_name, fp.persona,
         m.account_role::text,
         public.trz_personas_for_role(m.account_role) as accepted,
         (case
           when m.account_role is null then 'no platform membership: this persona answers to nothing'
           when cardinality(public.trz_personas_for_role(m.account_role)) = 0
             then 'platform role is not a domestic operational seat: authorisation still rests on the demo persona'
           else 'persona contradicts the platform role'
         end)::text as problem
    from public.field_personas fp
    left join public.accounts_memberships m
      on m.user_id = fp.user_id and m.account_id = fp.account_id
   where fp.is_active
     and (p_account is null or fp.account_id = p_account)
     and (m.account_role is null
          or cardinality(public.trz_personas_for_role(m.account_role)) = 0
          or not (fp.persona = any (public.trz_personas_for_role(m.account_role))))
     -- A customer principal is deliberately not an LSP seat: it holds `owner` on its own account
     -- and no membership on the LSP's (ADR-013). That is the design, not drift.
     and fp.persona <> 'customer'::public.field_persona;
end $$;
comment on function public.trz_persona_role_drift(uuid) is
  'AT-PLT-015 · every active field persona whose authorisation does NOT rest on a platform role. Empty is the claim; anything listed here is a seat the Supabase Auth swap (T-1602) would silently break. dom114: a signed-in session must name an account and hold members.manage or roles.manage on it; before this it returned every tenant''s census, staff names and roles included, to any authenticated caller. A session with no end user (a seed, a migration, the owner) may still ask across all tenants, which is how the three seeds assert the invariant.';
revoke all on function public.trz_persona_role_drift(uuid) from public;
grant execute on function public.trz_persona_role_drift(uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 2 · public.trz_config_actor
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- plpgsql now, only because a SQL function cannot raise. Same signature, so this REPLACES dom075's
-- and starts no overload.
create or replace function public.trz_config_actor(p_user uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Unchanged and ahead of the gate: a NULL actor is dom075's "a write with no auth.uid()", it
  -- names nobody, and the screen already renders it as "system".
  if p_user is null then
    return null;
  end if;

  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    if not exists (
      select 1
        from public.accounts_memberships cm
       where cm.user_id = (select auth.uid())
         and public.trz_has_any(cm.account_id, array['tenant_settings.manage'])
         and (
           -- p_user belongs to that account...
           exists (select 1 from public.accounts_memberships tm
                    where tm.user_id = p_user and tm.account_id = cm.account_id)
           -- ...or has configured it, which is the only reason this function is ever called and the
           -- half that keeps the screen working for a colleague who has since left.
           or exists (select 1 from public.tenant_config tc
                       where tc.account_id = cm.account_id and tc.updated_by = p_user))
    ) then
      raise exception using
        errcode = '42501',
        message = 'You need tenant_settings.manage on an account this person belongs to or has configured, to put a name to who changed its configuration.';
    end if;
  end if;

  -- dom075's body, unchanged.
  return coalesce(
    (select a.name from public.accounts a
      where a.id = p_user and a.is_personal_account),
    (select fp.display_name from public.field_personas fp
      where fp.user_id = p_user limit 1));
end $$;
comment on function public.trz_config_actor(uuid) is
  'AT-PLTX-008 · a display name for a tenant_config.updated_by uuid: the personal account name, falling back to the field persona. NULL for a write with no auth.uid() (a migration or a seed), which the screen shows as "system". dom114: a signed-in session must hold tenant_settings.manage on an account p_user belongs to or has configured, because before this it put a name to ANY user id on the database for any authenticated caller.';
revoke all on function public.trz_config_actor(uuid) from public;
grant execute on function public.trz_config_actor(uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 3 · public.trz_customer_dependents
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- plpgsql for the same reason as section 2. Same signature, so this REPLACES dom085's.
create or replace function public.trz_customer_dependents(p_account uuid, p_customer uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    -- No separate "name an account" branch: p_account is already required, and a null one simply
    -- holds no permission, so it is refused by the same sentence as another tenant's.
    perform public.trz_require_any(p_account, array['customers.manage'],
                                   'read what stands against erasing a customer');
  end if;
  -- dom085's body, unchanged.
  return (select jsonb_build_object(
    'shipments',    (select count(*)::int from public.house_records        where account_id = p_account and billing_customer_id = p_customer),
    'invoices',     (select count(*)::int from public.customer_invoices    where account_id = p_account and billing_customer_id = p_customer),
    'credit_notes', (select count(*)::int from public.credit_notes         where account_id = p_account and billing_customer_id = p_customer),
    'bookings',     (select count(*)::int from public.bookings             where account_id = p_account and customer_id = p_customer),
    'provisions',   (select count(*)::int from public.provision_entries    where account_id = p_account and billing_customer_id = p_customer),
    -- The six that CASCADE. They do not refuse a delete; they disappear into one, which is why they
    -- are counted separately and shown separately: "this would also erase" is a different sentence
    -- from "this cannot be erased".
    'would_cascade', jsonb_build_object(
      'tax_identity',         (select count(*)::int from public.customer_tax_identities where account_id = p_account and customer_id = p_customer),
      'contacts',             (select count(*)::int from public.customer_contacts       where account_id = p_account and customer_id = p_customer),
      'rate_cards',           (select count(*)::int from public.customer_rate_cards     where account_id = p_account and customer_id = p_customer),
      'notification_configs', (select count(*)::int from public.notification_configs    where account_id = p_account and customer_id = p_customer),
      'spend_authorisations', (select count(*)::int from public.spend_authorisations    where account_id = p_account and customer_id = p_customer))
  ));
end $$;
comment on function public.trz_customer_dependents(uuid, uuid) is
  'AT-COM-002 · what stands against erasing one customer: the five relations whose foreign keys are ON DELETE NO ACTION and would refuse, and the five that are ON DELETE CASCADE and would vanish. One implementation, read by the no-hard-delete trigger, by the API''s DELETE answer and by the detail screen. dom114: a signed-in session must hold customers.manage on p_account, the permission the delete path asks, because before this it counted ANY account''s billing against ANY customer uuid for any authenticated caller. A view-only seat is refused, and trz_customer_detail withholds the block rather than raising.';
revoke all on function public.trz_customer_dependents(uuid, uuid) from public;
grant execute on function public.trz_customer_dependents(uuid, uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 4 · public.trz_customer_detail · THE SCREEN, FOLLOWING THE NARROWED GATE
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- NOT ONE OF THE HOLES. dom087's function is SECURITY INVOKER, asks customers.view | customers.manage
-- for itself, and answers an id from another tenant with P0002 rather than 403. It is re-defined
-- here for ONE reason: it called section 3 unconditionally, so narrowing that gate to
-- customers.manage would have made a view-only seat's customer page raise 42501 instead of drawing.
--
-- dom087's body is unchanged except that the erasure block is now CONDITIONAL on the permission the
-- block is about. `can_manage` was already computed in the returned object from exactly this
-- question, so the function was already asking it; it is now asked once, into a variable, and used
-- twice.
--
--   dependents       the counts, or NULL. Null and not an object of zeros, because "you may not ask"
--                    and "nothing stands against erasing this" are different answers and a zeroed
--                    object would state the second while meaning the first. That is the rule
--                    routes/cus.ts states for its own DELETE, and the shape dom114 gave
--                    /plt/whoami's census in the same change.
--   erasable         false, unchanged, for everyone. It is a statement about the product and not
--                    about the caller: a customer is never erasable, whoever is asking.
--   erasure_refusal  the RULE for everyone, and the COUNTS only for a seat entitled to them. The
--                    sentence a view-only seat gets is true and complete as far as it goes; it
--                    simply does not enumerate. It is also a sentence that seat will never see,
--                    because erasure_refusal is what the screen shows after a refused delete and
--                    the Delete button is behind can_manage.
--
-- WHAT THE SCREEN DOES WITH IT. packages/ui-harness/src/admin/Customers.tsx drew the counts in TWO
-- places and only ONE of them was behind can_manage: the post-refusal chip row was, and the
-- "History against this customer" block was not. That block is now behind the null check and says
-- which permission the history needs, rather than rendering five zeros that would read as "this
-- customer has never traded". Both halves are the same decision as `dependents` being null.
create or replace function public.trz_customer_detail(p_account uuid, p_customer uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, extensions
as $$
declare
  v_cr      public.customer_relationships;
  v_t       public.customer_tax_identities;
  v_dep     jsonb;
  v_may     boolean;
begin
  perform public.trz_require_any(p_account, array['customers.view','customers.manage'], 'read a customer');

  select * into v_cr from public.customer_relationships
   where id = p_customer and lsp_account_id = p_account;
  if not found then
    -- P0002 · no_data_found. An id that belongs to another tenant lands here too, because RLS
    -- returned no row: the answer is "there is no such customer", not "there is one and you may not
    -- see it". An id must not be an oracle (the rule routes/portal.ts states).
    raise exception using errcode = 'P0002',
      message = 'There is no such customer on this account.';
  end if;

  select * into v_t from public.customer_tax_identities
   where customer_id = p_customer and account_id = p_account;

  -- The one question this file adds, asked once. dom087 already asked it for `can_manage`.
  v_may := public.trz_has_any(p_account, array['customers.manage']);
  if v_may then
    v_dep := public.trz_customer_dependents(p_account, p_customer);
  end if;

  return jsonb_build_object(
    'can_manage', v_may,
    'customer', jsonb_build_object(
      'customer_id',   v_cr.id,
      'customer_code', v_cr.customer_code,
      'customer_name', v_cr.customer_name,
      'customer_status', v_cr.customer_status,
      'customer_account_id', v_cr.customer_account_id,
      'primary_contact_name',  v_cr.primary_contact_name,
      'primary_contact_email', v_cr.primary_contact_email,
      'primary_contact_phone', v_cr.primary_contact_phone,
      'created_at',    v_cr.created_at,
      'updated_at',    v_cr.updated_at),
    -- Null when the customer has no identity on file, and the screen says so rather than drawing an
    -- empty GSTIN box that looks filled in. A missing identity is the state dom071 counts and skips.
    'tax_identity', case when v_t.id is null then null else jsonb_build_object(
      'legal_name',        v_t.legal_name,
      'gstin',             v_t.gstin,
      'pan',               v_t.pan,
      'billing_address',   v_t.billing_address,
      'billing_city',      v_t.billing_city,
      'billing_pin',       v_t.billing_pin,
      'state_of_supply',   v_t.state_of_supply,
      'state_code',        v_t.state_code,
      'registration_type', v_t.registration_type,
      'invoice_format',    v_t.invoice_format,
      'last_modified',     v_t.last_modified) end,
    'invoiceable', (v_t.gstin is not null and v_t.registration_type = 'regular'),
    -- Why not, in the generator's own words, so the screen and the refusal agree.
    'not_invoiceable_because', case
      when v_t.id is null then 'This customer has no GST identity on file. A tax invoice cannot be issued to it.'
      when v_t.gstin is null then format('This customer is recorded as %s and has no GSTIN, so it cannot be sent a tax invoice.', v_t.registration_type)
      when v_t.registration_type <> 'regular' then format('This customer is recorded as %s.', v_t.registration_type)
      else null end,
    'contacts', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', c.id, 'kind', c.kind, 'name', c.name, 'email', c.email, 'phone', c.phone,
                    'is_default', c.is_default, 'is_active', c.is_active) order by c.kind, c.name), '[]'::jsonb)
                   from public.customer_contacts c
                  where c.account_id = p_account and c.customer_id = p_customer),
    -- NULL, not an object of zeros, when the caller may not ask. See the header.
    'dependents', v_dep,
    -- THE DISTINCTION THIS LANE EXISTS TO MAKE, stated on the page rather than discovered by trying.
    -- Erasure is never available; deactivation always is. The counts say what would be affected.
    'erasable', false,
    'erasure_refusal', case when not v_may
      then 'A customer is deactivated, never erased.'
      else format(
        'A customer is deactivated, never erased. %s',
        case when (v_dep->>'shipments')::int + (v_dep->>'invoices')::int + (v_dep->>'credit_notes')::int
                  + (v_dep->>'bookings')::int + (v_dep->>'provisions')::int > 0
             then format('%s shipment(s), %s invoice(s), %s credit note(s), %s booking(s) and %s provision entr(ies) already exist against it.',
                         v_dep->>'shipments', v_dep->>'invoices', v_dep->>'credit_notes', v_dep->>'bookings', v_dep->>'provisions')
             else 'Nothing has been billed to it yet, but deleting it would still erase its GST identity, contacts, rate cards, notification settings and blanket purchase orders.'
        end) end);
end $$;
comment on function public.trz_customer_detail(uuid, uuid) is
  'AT-COM-003 · one customer: master record, GST identity, contacts, what stands against erasing it, and whether a tax invoice can be issued. SECURITY INVOKER; an id from another tenant answers P0002, not 403. dom114: the erasure block (dependents, and the counts half of erasure_refusal) is withheld from a seat without customers.manage, because dom114 made the counts a customers.manage act. `dependents` is NULL there and not a zeroed object, so "may not ask" stays distinguishable from "nothing stands against it".';
revoke all on function public.trz_customer_detail(uuid, uuid) from public;
grant execute on function public.trz_customer_detail(uuid, uuid) to authenticated, service_role;
