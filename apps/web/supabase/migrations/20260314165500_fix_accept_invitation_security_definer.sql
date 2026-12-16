-- Fix: Add SECURITY DEFINER to accept_invitation function.
-- Without it, the function runs as SECURITY INVOKER and the INSERT into
-- accounts_memberships is blocked by RLS, causing invitations to be consumed
-- without creating a membership row.
create or replace function accept_invitation (token text, user_id uuid) returns uuid
security definer
set
  search_path = '' as $$
declare
    target_account_id uuid;
    target_role varchar(50);
begin
    select
        account_id,
        role into target_account_id,
        target_role
    from
        public.invitations
    where
        invite_token = token
        and expires_at > now();

    if not found then
        raise exception 'Invalid or expired invitation token';
    end if;

    insert into public.accounts_memberships(
        user_id,
        account_id,
        account_role)
    values (
        accept_invitation.user_id,
        target_account_id,
        target_role);

    delete from public.invitations
    where invite_token = token;

    return target_account_id;
end;
$$ language plpgsql;

grant execute on function accept_invitation (text, uuid) to service_role;
