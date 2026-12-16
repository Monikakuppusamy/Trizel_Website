BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(46);

-- ============================================================
-- Confused deputy on invoice files: public.invoices.file_path
-- must belong to the row's own account, and once set it must not
-- be changed by an end-user session.
--
-- THE DEFECT. invoices_insert and invoices_update (20250617120013_
-- comprehensive_schema_fixes.sql) are membership-only:
--
--   account_id = auth.uid() OR has_role_on_account(account_id)
--
-- They say nothing about file_path. So ANY member of tenant B, with
-- no invoices permission at all, could insert a row of its own
-- whose file_path is tenant A's object path, or rewrite file_path on
-- a row it can already see. The process-invoice edge function then
-- downloaded that object with the SERVICE ROLE and wrote the AI
-- extraction into the readable row. Object paths leak to the
-- attacker through the invoices_vendor_view RLS policy on public.invoices (it is a
-- policy, not a view; an LSP reads the
-- file_path of the shipper rows it is linked to).
--
-- THE GUARD. 20261021130000_invoices_file_path_account_guard.sql
-- adds a BEFORE INSERT OR UPDATE OF file_path, account_id trigger.
-- For an end-user session (authenticated or anon) it enforces an
-- ALLOW-LIST, not a deny-list:
--
--   shape   : {account_id}/{segment}[/{segment}...] where every
--             segment after the first matches [A-Za-z0-9_-][A-Za-z0-9._-]*
--             (no '%', no backslash, no space, no unicode, no segment
--             that starts with '.', no empty segment, no trailing '/').
--             The first segment is compared to the row's account_id
--             case-insensitively; the canonical form is lowercase.
--   insert  : file_path NULL is fine; a value must have the shape
--   update  : file_path and account_id unchanged is fine; NULL to value
--             must have the shape; any change away from a non-NULL
--             value is refused; an account_id change re-tests the
--             existing path against the NEW account_id
--
-- A deny-list of literal '..' was the first version and was bypassed
-- by %2e%2e, .%2E and backslash forms, which a WHATWG URL parser (the
-- one Deno's fetch uses) collapses exactly like '..'.
--
-- service_role and the table owner are not constrained, and no
-- CHECK constraint is added, so a legacy row (older path shape)
-- still takes ordinary updates.
--
-- ENVIRONMENT NOTE. The behavioural part reads and writes
-- public.invoices as `authenticated`. It needs the table grants the
-- clean room's GRANT-BRIDGE.sql or a real Supabase stack supply.
-- If PART 1 is green and PART 2 aborts with `permission denied`,
-- fix the grants, not the guard.
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL (catalog only, no fixture)
-- ============================================================

select is(
  (select count(*)::int from pg_trigger t
    where t.tgrelid = 'public.invoices'::regclass
      and not t.tgisinternal
      and t.tgname = 'invoices_guard_file_path'
      and t.tgenabled = 'O'
      and (t.tgtype & 2) = 2     -- BEFORE
      and (t.tgtype & 4) = 4     -- INSERT
      and (t.tgtype & 16) = 16   -- UPDATE
      and (select array_agg(a.attname::text order by a.attname::text)
             from unnest(t.tgattr) k(attnum)
             join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k.attnum)
          = array['account_id', 'file_path']),
  1,
  'FP-01: an enabled BEFORE INSERT OR UPDATE OF file_path, account_id trigger invoices_guard_file_path exists on public.invoices'
);

select is(
  (select count(*)::int from pg_constraint c
    where c.conrelid = 'public.invoices'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%file_path%'),
  0,
  'FP-02: no CHECK constraint mentions file_path, so legacy rows are never revalidated'
);

-- ============================================================
-- PART 2: BEHAVIOURAL
-- Tenants A and B, each with an owner and a plain `member` seat
-- (the member role holds no invoices.* permission), an LSP linked
-- to A, and a signed-in stranger.
-- ============================================================

select tests.create_supabase_user('ifp_a_owner',  'ifp_a_owner@test.com');
select tests.create_supabase_user('ifp_a_member', 'ifp_a_member@test.com');
select tests.create_supabase_user('ifp_b_owner',  'ifp_b_owner@test.com');
select tests.create_supabase_user('ifp_b_member', 'ifp_b_member@test.com');
select tests.create_supabase_user('ifp_lsp_owner', 'ifp_lsp_owner@test.com');

set local role service_role;
select public.create_team_account('IfpTenantA'::text, tests.get_supabase_uid('ifp_a_owner'));
select public.create_team_account('IfpTenantB'::text, tests.get_supabase_uid('ifp_b_owner'));
select public.create_team_account('IfpLsp'::text,     tests.get_supabase_uid('ifp_lsp_owner'));
reset role;

select set_config('test.a',   makerkit.get_account_id_by_slug('ifptenanta')::text, true);
select set_config('test.b',   makerkit.get_account_id_by_slug('ifptenantb')::text, true);
select set_config('test.lsp', makerkit.get_account_id_by_slug('ifplsp')::text,     true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('ifp_a_member'), 'member'),
  (current_setting('test.b')::uuid, tests.get_supabase_uid('ifp_b_member'), 'member');

-- Three rows of tenant A, written as the table owner (maintenance), which the guard does not
-- constrain:
--   1  a conforming path, linked to the LSP as its vendor
--   2  a LEGACY shape: first segment is not an account id
--   3  no file yet
insert into public.invoices (id, account_id, vendor_account_id, status, file_name, file_path) values
  ('f0000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, current_setting('test.lsp')::uuid,
   'received', 'a-ok.pdf', current_setting('test.a') || '/2026-10-01/1700000000000-aaaa.pdf'),
  ('f0000000-0000-0000-0000-000000000002', current_setting('test.a')::uuid, null,
   'received', 'a-legacy.pdf', 'uploads/2025/legacy-shape.pdf'),
  ('f0000000-0000-0000-0000-000000000003', current_setting('test.a')::uuid, null,
   'received', 'a-nofile.pdf', null);

select ok(
  (select count(*) = 3 from public.invoices
    where id in ('f0000000-0000-0000-0000-000000000001',
                 'f0000000-0000-0000-0000-000000000002',
                 'f0000000-0000-0000-0000-000000000003')),
  'FP-03: the owner (maintenance) session can seed a conforming row, a legacy-shape row and a file-less row'
);

-- ------------------------------------------------------------
-- The exploit, stated literally. Tenant B's owner inserts a row
-- of its OWN, status 'received', pointing at tenant A's object.
-- ------------------------------------------------------------

select makerkit.authenticate_as('ifp_b_owner');

select throws_ok(
  format($$ insert into public.invoices (account_id, status, file_name, file_path)
            values (%L, 'received', 'stolen.pdf', %L) $$,
         current_setting('test.b'),
         current_setting('test.a') || '/2026-10-01/1700000000000-aaaa.pdf'),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-04: tenant B cannot insert its own row whose file_path is tenant A''s object path'
);

select throws_ok(
  format($$ insert into public.invoices (account_id, status, file_name, file_path)
            values (%L, 'received', 'legacy-forge.pdf', 'uploads/2025/legacy-shape.pdf') $$,
         current_setting('test.b')),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-05: an end-user insert may not smuggle in a path that carries no account id at all'
);

select throws_ok(
  format($$ insert into public.invoices (account_id, status, file_name, file_path)
            values (%L, 'received', 'dots.pdf', %L) $$,
         current_setting('test.b'),
         current_setting('test.b') || '/../' || current_setting('test.a') || '/2026-10-01/x.pdf'),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-06: a path that starts with the own account id but climbs out with .. is refused'
);

-- The path-shape bypasses. Each of these starts with the CALLER'S OWN account id (B) and so
-- passes a first-segment test; the shape rule is what refuses them. The first four are the ones a
-- deny-list of the literal segment '..' let through: a WHATWG URL parser (Deno's fetch) collapses
-- %2e%2e, .%2E and the backslash form exactly as it collapses '..'.
select throws_ok(
  format($$ insert into public.invoices (account_id, status, file_name, file_path)
            values (%L, 'received', 'bypass.pdf', %L) $$,
         current_setting('test.b'),
         current_setting('test.b') || v.path),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-06' || v.tag || ': refused path shape: ' || v.label
)
from (values
  ('a', 'percent-encoded dot dot',        '/x/%2e%2e/y.pdf'),
  ('b', 'dot plus percent-encoded dot',   '/x/.%2E/y.pdf'),
  ('c', 'backslash dot dot',              '/x' || chr(92) || '..' || chr(92) || 'y.pdf'),
  ('d', 'trailing dot segment',           '/x/y.pdf/.'),
  ('e', 'leading dot segment',            '/.hidden/y.pdf'),
  ('f', 'empty segment',                  '//y.pdf'),
  ('g', 'space in a segment',             '/my invoice.pdf'),
  ('h', 'unicode in a segment',           '/x/' || chr(252) || 'n' || chr(239) || '.pdf'),
  ('i', 'trailing slash',                 '/x/y.pdf/'),
  ('j', 'percent sign',                   '/x/y%20z.pdf'),
  ('k', 'trailing newline',               '/x/y.pdf' || chr(10)),
  ('l', 'only the account id',            ''),
  ('m', 'single dot segment',             '/x/./y.pdf')
) as v(tag, label, path);

select lives_ok(
  format($$ insert into public.invoices (id, account_id, status, file_name, file_path)
            values ('f0000000-0000-0000-0000-0000000000b2', %L, 'received', 'b-upper.pdf', %L) $$,
         current_setting('test.b'),
         upper(current_setting('test.b')) || '/2026-10-02/1700000000003-dddd.pdf'),
  'FP-06n: the first segment is compared case-insensitively (canonical form: lowercase), so an upper-case prefix of the own id is accepted'
);

select lives_ok(
  format($$ insert into public.invoices (id, account_id, status, file_name, file_path)
            values ('f0000000-0000-0000-0000-0000000000b3', %L, 'received', 'b-dots.pdf', %L) $$,
         current_setting('test.b'),
         current_setting('test.b') || '/2026-10-02/a.b-c_d.tar.gz'),
  'FP-06o: dots, dashes and underscores inside a segment are fine (the real upload and email shapes)'
);

select lives_ok(
  format($$ insert into public.invoices (id, account_id, status, file_name, file_path)
            values ('f0000000-0000-0000-0000-0000000000b1', %L, 'received', 'b-own.pdf', %L) $$,
         current_setting('test.b'),
         current_setting('test.b') || '/2026-10-02/1700000000001-bbbb.pdf'),
  'FP-07: tenant B can still insert a row whose file_path sits under its own account id'
);

-- Tenant B's owner cannot reach tenant A's rows at all (RLS), so an UPDATE changes nothing.
-- A row count needs a function: a data-modifying CTE is not allowed inside a sub-select.
create function pg_temp.ifp_update_count(p_id uuid, p_path text) returns int
language plpgsql as $$
declare n int;
begin
  update public.invoices set file_path = p_path where id = p_id;
  get diagnostics n = row_count;
  return n;
end $$;

select is(
  pg_temp.ifp_update_count('f0000000-0000-0000-0000-000000000001'::uuid,
                           current_setting('test.b') || '/2026-10-02/x.pdf'),
  0,
  'FP-08: tenant B''s owner updates zero rows of tenant A (RLS still holds)'
);

-- ------------------------------------------------------------
-- A plain member of tenant A (no invoices permission). The update
-- policy is membership-only, so RLS lets the UPDATE through; the
-- guard is what stops it.
-- ------------------------------------------------------------

select makerkit.authenticate_as('ifp_a_member');

select throws_ok(
  format($$ update public.invoices set file_path = %L
             where id = 'f0000000-0000-0000-0000-000000000001' $$,
         current_setting('test.b') || '/2026-10-02/1700000000001-bbbb.pdf'),
  '42501',
  'invoices.file_path cannot be changed once set',
  'FP-09: a plain member cannot repoint an A row at tenant B''s object'
);

select throws_ok(
  format($$ update public.invoices set file_path = %L
             where id = 'f0000000-0000-0000-0000-000000000001' $$,
         current_setting('test.a') || '/2026-10-01/another-file-of-a.pdf'),
  '42501',
  'invoices.file_path cannot be changed once set',
  'FP-10: even a same-account path cannot replace a file_path that is already set'
);

select throws_ok(
  $$ update public.invoices set file_path = null
      where id = 'f0000000-0000-0000-0000-000000000001' $$,
  '42501',
  'invoices.file_path cannot be changed once set',
  'FP-11: a set file_path cannot be cleared by an end-user session either'
);

select throws_ok(
  format($$ update public.invoices set file_path = %L
             where id = 'f0000000-0000-0000-0000-000000000002' $$,
         current_setting('test.a') || '/2026-10-01/replace-legacy.pdf'),
  '42501',
  'invoices.file_path cannot be changed once set',
  'FP-12: a legacy-shape file_path is frozen too (it is set, so it cannot be replaced)'
);

select throws_ok(
  format($$ update public.invoices set file_path = %L
             where id = 'f0000000-0000-0000-0000-000000000003' $$,
         current_setting('test.b') || '/2026-10-02/1700000000001-bbbb.pdf'),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-13: NULL to a value is allowed only for the row''s own account, so B''s path is refused on an A row'
);

-- ------------------------------------------------------------
-- Ordinary traffic must keep working, including on a legacy row.
-- ------------------------------------------------------------

select lives_ok(
  $$ update public.invoices set processing_notes = 'touched by a member'
      where id = 'f0000000-0000-0000-0000-000000000002' $$,
  'FP-14: an ordinary update of a LEGACY-shape row (no file_path in the SET list) still works'
);

select lives_ok(
  $$ update public.invoices set processing_notes = 'full row write',
                                file_path = 'uploads/2025/legacy-shape.pdf'
      where id = 'f0000000-0000-0000-0000-000000000002' $$,
  'FP-15: an update that restates the unchanged legacy file_path (an ORM full-row write) still works'
);

select is(
  (select processing_notes from public.invoices
    where id = 'f0000000-0000-0000-0000-000000000002'),
  'full row write',
  'FP-16: that write really landed'
);

select makerkit.authenticate_as('ifp_a_owner');

select lives_ok(
  $$ update public.invoices set status = 'processing'
      where id = 'f0000000-0000-0000-0000-000000000002' $$,
  'FP-17: a status change on the LEGACY-shape row still works'
);

-- The upload action's exact two-step: insert without a path, then set it.
select lives_ok(
  format($$ insert into public.invoices (id, account_id, status, file_name, created_by)
            values ('f0000000-0000-0000-0000-0000000000a1', %L, 'received', 'upload.pdf', %L) $$,
         current_setting('test.a'), tests.get_supabase_uid('ifp_a_owner')),
  'FP-18: the upload action''s first step (insert with no file_path) works'
);

select lives_ok(
  format($$ update public.invoices set file_path = %L
             where id = 'f0000000-0000-0000-0000-0000000000a1' $$,
         current_setting('test.a') || '/2026-10-21/1700000000002-cccc.pdf'),
  'FP-19: the upload action''s second step (NULL to own-account path) works'
);

select is(
  (select file_path from public.invoices where id = 'f0000000-0000-0000-0000-0000000000a1'),
  current_setting('test.a') || '/2026-10-21/1700000000002-cccc.pdf',
  'FP-20: and the path is stored as written'
);

-- ------------------------------------------------------------
-- The LSP linked to A can read A''s object path through
-- the invoices_vendor_view policy (a policy on public.invoices, not a view; that exposure is unchanged and is why the
-- guard matters), but cannot write into it, nor forge a row of its
-- own that borrows the shipper''s object.
-- ------------------------------------------------------------

select makerkit.authenticate_as('ifp_lsp_owner');

select isnt_empty(
  $$ select file_path from public.invoices
      where id = 'f0000000-0000-0000-0000-000000000001' $$,
  'FP-21: the linked LSP still reads the shipper row (premise: it can learn the object path)'
);

select throws_ok(
  format($$ insert into public.invoices (account_id, status, file_name, file_path)
            values (%L, 'received', 'lsp-borrow.pdf', %L) $$,
         current_setting('test.lsp'),
         current_setting('test.a') || '/2026-10-01/1700000000000-aaaa.pdf'),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-22: the LSP cannot insert a row of its own that borrows the shipper''s object path'
);

-- ------------------------------------------------------------
-- Moving a row to another account while keeping its path. The update policy has no
-- account_id guard of its own, so a plain member can point account_id at their personal account;
-- the trigger fires on account_id too and re-tests the existing path against the NEW account.
-- ------------------------------------------------------------

select makerkit.authenticate_as('ifp_a_member');

select throws_ok(
  format($$ update public.invoices set account_id = %L
             where id = 'f0000000-0000-0000-0000-000000000001' $$,
         tests.get_supabase_uid('ifp_a_member')),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-22a: a plain member cannot move an A row (with A''s path) into their personal account'
);

select throws_ok(
  format($$ update public.invoices set account_id = %L
             where id = 'f0000000-0000-0000-0000-000000000002' $$,
         tests.get_supabase_uid('ifp_a_member')),
  '42501',
  'invoices.file_path must be the owning account id followed by plain path segments',
  'FP-22b: nor can a LEGACY-shape row be moved (its path does not match the new account either)'
);

select lives_ok(
  $$ update public.invoices set processing_notes = 'no account change'
      where id = 'f0000000-0000-0000-0000-000000000002' $$,
  'FP-22c: an update that changes neither file_path nor account_id still works on the legacy row'
);

-- ------------------------------------------------------------
-- Maintenance paths stay open: service_role and the table owner.
-- ------------------------------------------------------------

set local role service_role;

select lives_ok(
  format($$ update public.invoices set file_path = %L
             where id = 'f0000000-0000-0000-0000-000000000001' $$,
         current_setting('test.a') || '/2026-10-01/maintenance-by-service-role.pdf'),
  'FP-23: service_role can still change an existing file_path'
);

select lives_ok(
  $$ update public.invoices set file_path = 'uploads/2025/relocated-legacy.pdf'
      where id = 'f0000000-0000-0000-0000-000000000002' $$,
  'FP-24: service_role can still write a legacy-shape path (backfills and repairs)'
);

select lives_ok(
  format($$ update public.invoices set account_id = %L
             where id = 'f0000000-0000-0000-0000-000000000003' $$,
         current_setting('test.b')),
  'FP-24a: service_role can still move a row to another account (maintenance)'
);

select lives_ok(
  format($$ update public.invoices set account_id = %L
             where id = 'f0000000-0000-0000-0000-000000000003' $$,
         current_setting('test.a')),
  'FP-24b: and move it back'
);

reset role;

select lives_ok(
  format($$ update public.invoices set file_path = %L
             where id = 'f0000000-0000-0000-0000-000000000001' $$,
         current_setting('test.a') || '/2026-10-01/maintenance-by-owner.pdf'),
  'FP-25: the table owner session can still change an existing file_path'
);

-- Final state check: nothing a refused statement attempted survived.
select is(
  (select count(*)::int from public.invoices
    where file_path like current_setting('test.a') || '/%'
      and account_id <> current_setting('test.a')::uuid),
  0,
  'FP-26: no row of tenant B (or the LSP) ended up pointing at a tenant A object'
);

-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
