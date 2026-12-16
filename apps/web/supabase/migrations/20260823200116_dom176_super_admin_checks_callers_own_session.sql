-- dom176 · the super-admin check now uses the caller's own session and never returns null.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- public.is_super_admin()
--
-- The function (previously 20251207002214_fix_usage_analytics_column_ambiguity.sql, which replaced the makerkit original in
-- 20250302043537_mfa-rls-super-admin.sql) answers two questions: does the caller's token carry the super-admin role in
-- app_metadata, and is the session at aal2. It is the gate on every platform-wide administration path. Counted on a
-- clean-room database built from this tree, 15 Nov 2026: 64 RLS policies on 43 tables name it (reference data, billing,
-- usage, documents, storage), including the RESTRICTIVE write gates of dom143 (public.locations) and 20261021140000
-- (public.charge_codes); 13 functions call it, among them dom174's account-type trigger, the blog helpers is_blog_editor and
-- is_blog_member, team_account_workspace, and nine SECURITY DEFINER functions that open with
-- `IF NOT public.is_super_admin() THEN RAISE` (one of them as `auth.uid() != v_user_id AND NOT public.is_super_admin()`).
--
-- THE STATE BEFORE THIS FILE.
--   * The aal was read from the user's NEWEST auth.sessions row (`where user_id = auth.uid() order by created_at desc
--     limit 1`), not from the session the request was made with. The answer for one session therefore depended on the
--     user's other sessions.
--   * With the role claim present and no auth.sessions row for the user, `return v_session_aal = 'aal2'` returned NULL
--     rather than false. A policy reads NULL as false; a plpgsql `IF NOT ...` does not, so the guards written that way
--     (and `not public.is_blog_editor()` in protect_blog_post_publishing, through is_blog_editor's
--     `public.is_super_admin() or exists (...)`) depended on the answer being a definite boolean.
--
-- THE RULE NOW.
--   * The role claim is read exactly as before: `(auth.jwt() ->> 'app_metadata')::jsonb ->> 'role' = 'super-admin'`.
--     Without it the answer is false.
--   * The session is the one the token names: its `session_id` claim, which Supabase Auth writes into every access token
--     and which is auth.sessions.id. That row must exist, belong to the caller (user_id = auth.uid()), be at aal2, and not
--     be past its expiry (auth.sessions.not_after, when Supabase Auth has set one).
--     A token with no session_id claim, or one that is not a uuid, gets false, not an error.
--   * The function returns true or false and nothing else: the session half is an EXISTS, and the claim half is coalesced
--     to false before it is used. So every caller that writes `IF NOT public.is_super_admin()` refuses whenever the answer
--     is not a definite yes.
--
-- WHAT DOES NOT CHANGE. The signature () returns boolean, SECURITY DEFINER (it must read auth.sessions, which a signed-in
-- role cannot), search_path pinned to '', the owner and the EXECUTE grants (authenticated and service_role): `create or
-- replace` keeps them, and this file grants nothing. It is now declared STABLE, where the previous definition took plpgsql's
-- default of VOLATILE: it reads the token and one table, writes nothing, and gives the same answer throughout a statement.
-- No caller changes; each was read against the new answer (true or false, never NULL), and none needs a different one.
--
-- WHO IS AFFECTED. A super admin signed in at aal2 is recognised in that session exactly as before. A session of the same
-- user that is still at aal1 is not recognised, whatever the user's other sessions are. A token whose session row is gone
-- (signed out or revoked), or whose session's not_after has passed, is not recognised for the rest of the token's lifetime.
-- A session whose not_after is NULL is treated as not expired.
--
-- THE REVERSE. This redefines a platform function, so the generated per-file reverse leaves this definition in place
-- (docs/CLEANROOM.md, "Files whose reverse puts nothing back"). To roll it back, re-run ONLY the is_super_admin statement
-- of 20251207002214_fix_usage_analytics_column_ambiguity.sql, its lines 8 to 32 (`CREATE OR REPLACE FUNCTION
-- public.is_super_admin()` through `$$ LANGUAGE plpgsql SECURITY DEFINER;`), then this file's reverse. Not the whole file:
-- the same file also redefines get_usage_analytics, and later migrations have redefined that since. Rolling back brings back
-- the previous answer rules in full: the user's newest session row decides, a missing row gives NULL, no expiry check, and
-- VOLATILE. It leaves this file's COMMENT ON FUNCTION in place, describing the rules that are no longer there, until it is
-- replaced or removed by hand. The EXECUTE grants are not touched either way.
-- ═════════════════════════════════════════════════════════════════════════════════════════════

create or replace function public.is_super_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims       jsonb := auth.jwt();
  v_session_text text;
  v_session_id   uuid;
begin
  -- The role claim, read the way the previous definition read it.
  if not coalesce((v_claims ->> 'app_metadata')::jsonb ->> 'role' = 'super-admin', false) then
    return false;
  end if;

  -- The session this token was issued for. Checked against the uuid shape first, so a missing or malformed claim is a
  -- plain false rather than a cast error.
  v_session_text := v_claims ->> 'session_id';
  if v_session_text is null
     or v_session_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_session_id := v_session_text::uuid;

  -- That session, and no other session of the user, must be at aal2 and not past its expiry. EXISTS is true or false,
  -- never NULL.
  return exists (
    select 1
      from auth.sessions s
     where s.id = v_session_id
       and s.user_id = auth.uid()
       and s.aal = 'aal2'
       and (s.not_after is null or s.not_after > now())
  );
end
$$;

comment on function public.is_super_admin() is
  'dom176. True only when the token carries app_metadata.role = super-admin AND the auth.sessions row named by the token''s own session_id claim belongs to the caller, is at aal2 and is not past its not_after; false otherwise, never NULL. Previously 20251207002214, which read the user''s newest session row. SECURITY DEFINER to read auth.sessions; search_path pinned to ''''.';
