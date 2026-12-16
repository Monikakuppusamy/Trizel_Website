-- 120 · TRZ-173 · the command ledger is keyed by (account_id, operation_id), not by operation_id alone.
--
-- THE DEFECT. Reproduced on 15 Oct 2026 on a throwaway database built from these migrations with
-- scripts/seed-demo.sql applied, against the demo API with this file absent. public.processed_operations
-- is the server half of command idempotency (dom005) and its primary key was operation_id ALONE, across
-- every tenant, while the replay lookup in packages/demo-api reads through row level security. RLS scopes
-- by the caller's memberships, so a row filed under tenant B is invisible to tenant A and still occupies
-- A's operation_id. If a command is ever drained under the wrong tenant, a ledger row lands under THAT
-- tenant (a REJECTED result is recorded too). When the rightful tenant resends the same operation_id its
-- lookup finds nothing, runs the command, and the insert fails with
--     duplicate key value violates unique constraint "processed_operations_pkey"
-- returned as HTTP 500, on every retry, for ever. The capture can never sync, which breaks the engine's
-- hold-and-never-discard rule from the server side. Per the field app audit that found it, it is
-- reachable because ensureClaimed pass 1 adopts pre-v7 unowned queue rows to whoever signs in first on
-- a shared handset, and that can be a person at a different company (the app is outside this
-- repository, so that half is reported here, not re-verified).
--
-- THE SAME SHAPE, TWICE MORE (both dom010):
--   photo_upload_staging  PRIMARY KEY (operation_id)   strands a photo. The wrong tenant's first chunk
--                         creates the staging row; every chunk from the rightful tenant is then a 500
--                         on photo_upload_staging_pkey, and its /photos/status never moves off zero.
--   lr_documents          UNIQUE (operation_id)        would refuse a second tenant's finished document
--                         on lr_documents_operation_id_key.
--
-- THE FIX. Each of the three keys gains account_id as its LEADING column, so the key is the exact pair
-- the row is filed under, and the index leads with account_id as docs/isolation-convention.md asks. The
-- new keys are strictly weaker than the old ones (anything unique on operation_id is unique on the pair),
-- so no existing row can violate them and nothing is deleted or rewritten. The two primary keys keep
-- their names. The lr_documents unique is renamed, because "_operation_id_key" would no longer say what
-- it enforces.
--
-- THE KEY IS ONLY HALF OF THE FIX. This file lets two tenants hold one operation_id. The READ side is the
-- replay lookup, and it has to read by the same pair the row is stored under, using the SESSION's
-- account_id and not RLS's idea of who is calling. RLS filters by the person's memberships, and
-- field_personas is UNIQUE (account_id, user_id) with no unique constraint on user_id alone, so one
-- person can hold seats at two companies. For that person an unscoped `where operation_id = $1` sees
-- BOTH companies' ledger rows through RLS and replays the other company's result as `replayed: true`,
-- HTTP 200, with the command never applied. That failure is silent, it exists today, and re-keying alone
-- does not close it. So the commit series that carries this file also changes every reader of these
-- three keys (packages/demo-api/server.ts, packages/demo-api/routes/ops.ts), and the one writer that
-- named the old key in an ON CONFLICT clause (packages/domain/src/documentService.ts, the lr_documents
-- upsert), which would otherwise fail with 42P10 the moment the global unique is gone.
--
-- WHAT THIS DOES NOT CHANGE. Policies: the 17 on these three tables reference account_id and never the
-- key, so they are untouched (17 before and 17 after, by catalogue count), and
-- migrations/tests/ledger_tenant_key.test.sql proves they still scope rows to the tenant. Columns,
-- grants and every other index are untouched too. NOT in scope and NOT touched: the finding, reported
-- separately by the same audit and not re-verified here, that the server never compares a command's
-- target entity account_id with the session's account, and the findings held for a founder decision
-- (/photos/chunk has no persona or permission gate and writes the LR id verbatim from the query string,
-- public.devices is read by no code, there is no logout or revoke route, /debug/net is unauthenticated).
--
-- LOCKING. Each ALTER holds ACCESS EXCLUSIVE on its table while one btree over (account_id, operation_id)
-- is built. Negligible at demo volumes. If processed_operations has grown large by the time the phase-1a
-- line is promoted, apply it in a quiet window.
--
-- ROLLBACK. The generated reverse (migrations/reverse) lists all three tables as altered but not owned,
-- so it does not restore the global keys. That is deliberate: they could not be restored once two
-- tenants hold one operation_id, and the old shape is the defect.
--
-- RANGE ORDER (rule 9): references public.processed_operations (005), public.photo_upload_staging (010)
-- and public.lr_documents (010). All LOWER than 120.

alter table public.processed_operations
  drop constraint processed_operations_pkey,
  add constraint processed_operations_pkey primary key (account_id, operation_id);

alter table public.photo_upload_staging
  drop constraint photo_upload_staging_pkey,
  add constraint photo_upload_staging_pkey primary key (account_id, operation_id);

alter table public.lr_documents
  drop constraint lr_documents_operation_id_key,
  add constraint lr_documents_account_operation_uq unique (account_id, operation_id);

comment on constraint processed_operations_pkey on public.processed_operations is
  'TRZ-173 (dom120). One ledger row per (account_id, operation_id). It was operation_id alone, so a command drained under the wrong tenant consumed the id for the rightful one and every retry was an HTTP 500. Read it by the same pair, with the session''s account_id.';
comment on constraint photo_upload_staging_pkey on public.photo_upload_staging is
  'TRZ-173 (dom120). One staging row per (account_id, operation_id), for the reason processed_operations_pkey carries. Read it by the same pair.';
comment on constraint lr_documents_account_operation_uq on public.lr_documents is
  'TRZ-173 (dom120). A document operation_id is unique within an account, not across tenants. A regeneration upserts on (account_id, operation_id) and a lookup by operation_id must carry the account_id.';
