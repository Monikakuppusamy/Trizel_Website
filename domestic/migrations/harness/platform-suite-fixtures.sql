-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- TRZ-GATE10 · AT-CRIT-015 · the fixture the platform's own pgTAP suites were written against.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
--
-- WHY THIS FILE EXISTS, precisely. Twelve of the platform's 26 suites open with
--
--     select makerkit.set_identifier('primary_owner', 'test@makerkit.dev');
--
-- and `makerkit.set_identifier` is an UPDATE: it stamps a test identifier onto an auth.users row
-- FOUND BY EMAIL. Update nothing and it still returns the identifier, so the suite carries on and
-- dies several statements later on `User with identifier primary_owner not found`. Ten suites die
-- exactly that way, and one more (`account-permissions`) on a role named `custom-role` that
-- nothing creates.
--
-- Those rows used to come from Makerkit's stock `apps/web/supabase/seed.sql`. This project replaced
-- that file with its own 41 KB seed, and **nothing in the repository creates a single
-- `@makerkit.dev` user any more** - grep it. So the suites did not rot; their fixture was deleted
-- out from under them, and because nothing ran them, nobody noticed for as long as that has been
-- true.
--
-- WHY IT IS INJECTED PER SUITE RATHER THAN SEEDED ONCE. Every platform suite is `BEGIN … ROLLBACK`.
-- Injected into each suite's transaction, these rows exist for that suite and vanish with it: the
-- clean-room database at the end of step 6b is byte-identical to the one that entered it, so no
-- domestic suite, no demo seed and no vitest count can be changed by this file. A committed seed
-- would have to be trusted not to move somebody else's number. This does not.
--
-- WHAT IT DELIBERATELY DOES NOT DO. It creates no memberships by hand where the product can create
-- them: the team account comes from `public.create_team_account`, so the primary-owner membership
-- and role are the product's own work, not this file's opinion of them. The three additional
-- memberships are inserted directly because that is the only way to seat a user the product's
-- invite flow would otherwise have to complete, and they carry the roles the suites name.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

-- ── the seats, by email, because set_identifier finds them by email ──────────────────────────────
-- The local identifiers are prefixed `mkfx_` so they cannot collide with the identifiers a suite
-- sets for itself; every suite re-stamps these same rows under its own names moments later.
select tests.create_supabase_user('mkfx_primary_owner', 'test@makerkit.dev');
select tests.create_supabase_user('mkfx_owner',         'owner@makerkit.dev');
select tests.create_supabase_user('mkfx_member',        'member@makerkit.dev');
select tests.create_supabase_user('mkfx_custom',        'custom@makerkit.dev');
select tests.create_supabase_user('mkfx_super',         'super@makerkit.dev');
select tests.create_supabase_user('mkfx_regular',       'regular@makerkit.dev');
select tests.create_supabase_user('mkfx_mfa',           'mfa@makerkit.dev');
select tests.create_supabase_user('mkfx_partial',       'partial@makerkit.dev');
select tests.create_supabase_user('mkfx_malicious',     'malicious@makerkit.dev');
select tests.create_supabase_user('mkfx_concurrent',    'concurrent@makerkit.dev');
select tests.create_supabase_user('mkfx_revoking',      'revoking@makerkit.dev');
select tests.create_supabase_user('mkfx_transitioning', 'transitioning@makerkit.dev');

-- ── the custom role `account-permissions` seats a member into ────────────────────────────────────
-- LEVEL 18, AND NOT 3, AND THE REASON IS A DEFECT THIS FILE ALREADY CAUSED ONCE. Level 3 is the
-- obvious gap (1 owner, 2 member, then 4..17 and 19..27 belong to dom061's roles), and taking it
-- broke `team-accounts.test.sql`, which creates its own `admin` role as
-- `select 'admin', max(hierarchy_level)+1 from public.roles where name in ('owner','member')` -
-- arithmetic that lands on exactly 3. 18 is the other gap, between `lsp_accounts` and
-- `shipper_account_manager`, and nothing computes its way there.
-- Permissions are deliberately NOT granted here: `account-permissions.test.sql` grants
-- `members.manage` to this role itself, and doing it twice would make its own INSERT a duplicate.
insert into public.roles (name, hierarchy_level) values ('custom-role', 18);

-- ── the team account, created BY THE PRODUCT ─────────────────────────────────────────────────────
-- Name 'Makerkit' produces slug 'makerkit', which is what 41 assertions across the twelve suites
-- look up. create_team_account is service_role-only, and it is what writes the primary owner's
-- membership - so that membership is the product's, not this file's.
set local role service_role;
select public.create_team_account('Makerkit', tests.get_supabase_uid('mkfx_primary_owner'));
reset role;

-- ── the other three seats on that team ───────────────────────────────────────────────────────────
insert into public.accounts_memberships (account_id, user_id, account_role) values
  (makerkit.get_account_id_by_slug('makerkit'), tests.get_supabase_uid('mkfx_owner'),  'owner'),
  (makerkit.get_account_id_by_slug('makerkit'), tests.get_supabase_uid('mkfx_member'), 'member'),
  (makerkit.get_account_id_by_slug('makerkit'), tests.get_supabase_uid('mkfx_custom'), 'custom-role');
