-- dom138 · TRZ-316 · only a member who may manage invitations can write a vendor invitation, and the sign-up hook trusts only a
-- bounded one.
--
-- THE RULE. The sign-up hook (dom137, public.trz_before_user_created) treats an open row in public.vendor_invitations as the
-- right to sign up. That makes the table's write policy part of the sign-up gate. vendor_invitations_shipper_all (20250108121001)
-- was FOR ALL to PUBLIC and tested tenant membership only, so every member of a shipper account, a read-only seat included,
-- could write a row. Writing now needs the permission the invite-vendor action itself checks, invites.manage
-- (apps/web/app/home/[account]/vendors/_lib/server/vendor-actions.ts inviteVendorAction), through the platform's own
-- public.has_permission, the same test the customer_invitations INSERT and UPDATE policies apply (invites.manage). The sibling
-- tables differ: partner_invitations is gated on partners.manage, and public.invitations has no INSERT policy at all
-- (invitations_create_self was dropped by 20260107093634; its writes go through server actions on the admin client and through
-- trz_invite_member (dom082, SECURITY DEFINER, gated on invites.manage)).
-- Reading stays membership-based, so every member still sees the account's invitations.
--
-- WHO HOLDS invites.manage. The role literally named `member` holds it (20250708230000_implement_planned_roles_system.sql lines
-- 136 to 139), so a seat with that role may write vendor invitations. That is recorded as a product decision for the owner of
-- the roles model and is not changed here; plt_invite_only_sign_up.test.sql WG-09 pins the fact so a change to it is seen.
--
-- THE POLICIES. One FOR ALL policy cannot say this: its USING clause is also what DELETE is checked against, so it would leave
-- DELETE on membership. The old policy is therefore replaced by four. vendor_invitations_shipper_all keeps its name and becomes
-- the SELECT policy, because the existing suite (vendor-invitations-rls.test.sql, RLS-04) names it; the write policies are
-- vendor_invitations_shipper_insert, _update and _delete. vendor_invitations_received_view (the invited party's read) is untouched.
-- Writes by the service role, and by SECURITY DEFINER functions such as accept_vendor_invitation and the membership triggers,
-- are not subject to these policies and are unchanged.
--
-- THE HOOK'S BOUND. A row is trusted only while its expiry is no more than 30 days away. That is the longest a legitimate
-- invitation lives: public.vendor_invitations defaults expires_at to 30 days, public.invitations and
-- public.partner_invitations default it to 7, and a resend sets it to now() plus 7 or 30 days. The bound is measured from now()
-- and not from created_at, for two reasons: created_at is an ordinary column a writer can set, so it would be no bound at all,
-- and an invitation resent weeks after it was created carries an expiry that is far past created_at plus 30 days and must still
-- count. A stray row with a far-future expiry therefore never grants sign-up, on any of the three tables. The expiry test, the
-- status test and the address match are unchanged.
--
-- REVERSE. Generated (domestic/scripts/generate-reverse.py). It drops the four policies above, the SELECT one included, and does
-- not recreate the old membership-only FOR ALL policy: putting that back would put the hole back, and a rollback is allowed to be
-- wrong only toward too little access (members then read nothing here until a policy is added). The hook function keeps this
-- file's text until dom137's own reverse drops it.

drop policy if exists vendor_invitations_shipper_all on public.vendor_invitations;

create policy vendor_invitations_shipper_all on public.vendor_invitations
  for select
  using (
    shipper_account_id in (
      select account_id from public.accounts_memberships
      where user_id = auth.uid()
    )
  );

create policy vendor_invitations_shipper_insert on public.vendor_invitations
  for insert to authenticated
  with check (
    public.has_permission(auth.uid(), shipper_account_id, 'invites.manage'::public.app_permissions)
  );

create policy vendor_invitations_shipper_update on public.vendor_invitations
  for update to authenticated
  using (
    public.has_permission(auth.uid(), shipper_account_id, 'invites.manage'::public.app_permissions)
  )
  with check (
    public.has_permission(auth.uid(), shipper_account_id, 'invites.manage'::public.app_permissions)
  );

create policy vendor_invitations_shipper_delete on public.vendor_invitations
  for delete to authenticated
  using (
    public.has_permission(auth.uid(), shipper_account_id, 'invites.manage'::public.app_permissions)
  );

create or replace function public.trz_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(event -> 'user' ->> 'email', '')));
begin
  if v_email <> '' and (
       exists (select 1
                 from public.invitations i
                where lower(btrim(i.email)) = v_email
                  and i.expires_at > now()
                  and i.expires_at <= now() + interval '30 days')
    or exists (select 1
                 from public.partner_invitations p
                where lower(btrim(p.partner_email)) = v_email
                  and p.status = 'pending'
                  and p.expires_at > now()
                  and p.expires_at <= now() + interval '30 days')
    or exists (select 1
                 from public.vendor_invitations v
                where lower(btrim(v.vendor_email::text)) = v_email
                  and v.status = 'pending'
                  and v.expires_at > now()
                  and v.expires_at <= now() + interval '30 days')
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Sign-up is by invitation only'));
end;
$$;

comment on function public.trz_before_user_created(jsonb) is
  'TRZ-316 (dom137, dom138). Supabase Auth before_user_created hook: refuses a new user unless the address holds an open team, '
  'customer, claim-business, partner or vendor invitation that expires within 30 days. Callable by supabase_auth_admin only.';

-- create or replace keeps the owner and the grants dom137 set; state them again so this file does not depend on that.
revoke all on function public.trz_before_user_created(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trz_before_user_created(jsonb) to supabase_auth_admin;

do $$
begin
  if has_function_privilege('anon', 'public.trz_before_user_created(jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.trz_before_user_created(jsonb)', 'EXECUTE') then
    raise exception 'dom138: anon or authenticated can execute public.trz_before_user_created';
  end if;

  if not has_function_privilege('supabase_auth_admin', 'public.trz_before_user_created(jsonb)', 'EXECUTE') then
    raise exception 'dom138: supabase_auth_admin cannot execute public.trz_before_user_created';
  end if;
end;
$$;
