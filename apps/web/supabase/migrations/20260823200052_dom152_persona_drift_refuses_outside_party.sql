-- 152 · TRZ-SEC · the persona-role census refuses an outside party, as the other membership functions do.
--
-- trz_persona_role_drift(p_account) is SECURITY DEFINER and reads public.field_personas, a table dom150
-- hides from an outside party at the table layer. Its gate was
--
--     perform public.trz_require_any(p_account, public.trz_membership_admin_permissions(), ...)
--
-- which asks only for members.manage or roles.manage, and the platform gives both to shipper_account_manager,
-- an outside role. So that seat, seated on an LSP account, read every active persona there (display name,
-- user id, platform role) through the function while the table itself refused it. Every other membership
-- definer (trz_account_members, trz_account_invitations, trz_assignable_roles, trz_invite_member,
-- trz_revoke_invitation, trz_set_member_role) already goes through trz_require_membership_admin, which
-- refuses every role trz_outside_party_role names before it asks for a permission. This file moves the
-- census to the same gate and changes nothing else: the body below is dom114's, with that one call.
--
-- Found by the independent review of dom150; a probe of all 36 authenticated-callable domestic definer
-- functions for a gate whose permission set an outside role holds found this one and no other (the rest
-- either name no permission an outside role holds, or already use trz_require_membership_admin).
create or replace function public.trz_persona_role_drift(p_account uuid default null)
returns table (account_id uuid, user_id uuid, display_name text, persona public.field_persona,
               account_role text, accepted public.field_persona[], problem text)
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
    perform public.trz_require_membership_admin(p_account, public.trz_membership_admin_permissions(),
                                                'read the persona-role census');
  end if;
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
     -- A customer principal is deliberately not an LSP seat: it holds `owner` on its own account and no
     -- membership on the LSP's (ADR-013). That is the design, not drift.
     and fp.persona <> 'customer'::public.field_persona;
end $$;
