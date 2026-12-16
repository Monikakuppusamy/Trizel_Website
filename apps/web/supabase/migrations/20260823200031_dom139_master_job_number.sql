-- dom139 · TRZ-271 · 1A-LR-023 · OQ-018 · the job number: the master-level system reference.
--
-- WHAT THE CLIENT DECIDED (OQ-018, answered 20 Oct 2026). The job number is the master-level system reference, one
-- for each consolidation or master shipment, consistent with gross profit at master level. It is distinct from the LR
-- number (one for each consignor and consignee pair, public.next_lr_number, dom032) and from the MAWB (the airline's
-- reference, public.assign_mawb, dom089). Vendors see the job number; customers see their LR numbers and their own
-- references; the airline and the destination see the MAWB. Until this file the build had no such number at all.
--
-- THE FORMAT IS AN ASSUMPTION, AND IT IS CONFIGURATION. Broekman's own numbering convention is still open (OQ-014), so
-- the format agreed on TRZ-271 on 7 Nov 2026 is a placeholder: JOB/{yy}/{seq6}, for example JOB/26/000001. It is read
-- from tenant_config key job.number_format (registered in packages/domain/src/opsConfig.ts), so when Broekman's
-- convention arrives the tenant's row changes and the schema does not. Unlike lr.number_format this key is NOT read
-- with getRequired: a master shipment has to carry a job number from the moment it exists (an unnumbered master is the
-- state this file removes), and pgTAP fixtures, seeds and imports create masters on tenants that were never
-- provisioned with ops config. A tenant without the row numbers off the tenant-neutral default below, which carries no
-- client's prefix. Tokens: {yy} (the two-digit year of the master's creation in Asia/Kolkata), {seq6} (zero-padded to
-- six) and {seq} (unpadded). Anything else is literal. A format without a {seq...} token is refused.
--
-- HOW THE NUMBER IS ISSUED. By the database, as the row is inserted, so that EVERY path gets one: the ops desk's
-- CreateMasterShipment, masterShipmentService.create, the seeds and anything written later. A BEFORE INSERT trigger
-- asks public.next_job_number for the next number of the tenant's series, which is one upsert on
-- public.job_number_counters keyed (account, year). The upsert takes the counter row's lock, so two masters created
-- at the same moment on one tenant are issued one after the other and never the same number; the first number of a
-- year is an INSERT that a concurrent first number waits on (ON CONFLICT), then turns into an UPDATE. A number that is
-- already on a master of the tenant (an imported legacy number, or a format change that drops {yy}) is skipped, the
-- way next_lr_number skips one already on an LR. The unique index on (account_id, job_number) is the rule itself: the
-- counter is how numbers are chosen, the index is what refuses a duplicate however it arrives.
--
-- IT NEVER CHANGES ONCE ISSUED. The same trigger refuses, for EVERY role including the owner, an UPDATE that changes
-- job_number. A signed-in seat (authenticated or anon) may not supply its own number on INSERT either: the number is
-- the system's. service_role and the table owner may supply one, which is the door a data migration needs to carry a
-- master's existing job number across (TRZ-122, TRZ-136); the unique index still applies to it.
--
-- WHO MAY ADVANCE THE COUNTER. The template every domestic table carries (tenant isolation) plus the write gates in
-- the dom126 shape: one restrictive policy per command, shipments.manage on all three, which is what
-- master_shipments' own INSERT gate admits (dom124). The function is SECURITY INVOKER and runs as the seat inserting
-- the master, so a seat that may create a master may issue its number and no other seat can move the series. The
-- census in packages/domain/tests/writeGates.integration.test.ts holds the policy to that set.
--
-- WHERE IT IS SHOWN, AND WHERE IT IS NOT. This file adds the column; the ops desk's master list, master detail and the
-- control tower show it (packages/demo-api/routes/ops.ts). The vendor pickup request (TRZ-210) and the vendor-driver
-- job link (TRZ-229) are not built yet and will carry it when they are. Nothing a customer reads selects it: the
-- portal projection (dom035) and the customer documents (dom037, documentService) name their master columns one by
-- one and job_number is not among them, and mas_job_number.test.sql asserts that of the portal's tables.
--
-- EXISTING ROWS. Every master already in the environment is numbered by this file, oldest first, in the series of the
-- year it was created, before the column becomes NOT NULL. The backfill runs as the migration owner, so no policy
-- applies to it.
--
-- Conventions: domestic/docs/isolation-convention.md sections 2.2 (the write gate) and 2.3 (TRUNCATE).

-- ── 1 · the counter ───────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.job_number_counters (
  account_id  uuid not null references public.accounts(id) on delete cascade,
  year_yy     text not null,
  last_seq    int  not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (account_id, year_yy),
  constraint job_number_counters_year_chk check (year_yy ~ '^[0-9]{2}$'),
  constraint job_number_counters_seq_chk check (last_seq >= 0)
);
comment on table public.job_number_counters is
  'TRZ-271 · 1A-LR-023 · job number counters, one per (account, two-digit year). Advanced only through next_job_number(), which the master_shipments insert trigger calls.';

alter table public.job_number_counters enable row level security;
drop policy if exists "job_number_counters_select_policy" on public.job_number_counters;
create policy "job_number_counters_select_policy" on public.job_number_counters
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
drop policy if exists "job_number_counters_insert_policy" on public.job_number_counters;
create policy "job_number_counters_insert_policy" on public.job_number_counters
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
drop policy if exists "job_number_counters_update_policy" on public.job_number_counters;
create policy "job_number_counters_update_policy" on public.job_number_counters
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
drop policy if exists "job_number_counters_delete_policy" on public.job_number_counters;
create policy "job_number_counters_delete_policy" on public.job_number_counters
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.job_number_counters to authenticated, service_role;
-- isolation-convention 2.3: TRUNCATE is a table privilege RLS does not govern.
revoke truncate on table public.job_number_counters from anon, authenticated;

-- The write gates (dom126 shape). trz_may_see (dom061) also admits a caller on their own personal account.
drop policy if exists "job_number_counters_write_gate_insert" on public.job_number_counters;
create policy "job_number_counters_write_gate_insert" on public.job_number_counters
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "job_number_counters_write_gate_update" on public.job_number_counters;
create policy "job_number_counters_write_gate_update" on public.job_number_counters
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "job_number_counters_write_gate_delete" on public.job_number_counters;
create policy "job_number_counters_write_gate_delete" on public.job_number_counters
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── 2 · the formatter and the allocator ───────────────────────────────────────────────────────────────────────────
-- Pure: {yy}, {seq6} (zero-padded to six, never truncated: 1234567 stays 1234567) and {seq} (unpadded).
-- packages/domain/src/opsConfig.ts formatJobNumber mirrors it so a screen can show what the next number will look
-- like; the number itself is only issued here. lpad is not used for the padding because it TRUNCATES a value wider
-- than the pad (lpad('1000000', 6, '0') is '100000', a number already issued), so the zeros are added by hand.
create or replace function public.format_job_number(p_format text, p_yy text, p_seq int)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(p_format, '{yy}', p_yy), '{seq6}', repeat('0', greatest(6 - length(p_seq::text), 0)) || p_seq::text), '{seq}', p_seq::text)
$$;
comment on function public.format_job_number(text, text, int) is
  'TRZ-271 · substitutes {yy}, {seq6}, {seq} into a configured job number format. Pure.';
revoke all on function public.format_job_number(text, text, int) from public;
grant execute on function public.format_job_number(text, text, int) to authenticated, service_role;

-- Advance the tenant's series for the year and return the formatted, unused number. Runs as the caller.
create or replace function public.next_job_number(
  p_account_id uuid,
  p_format text default 'JOB/{yy}/{seq6}',
  p_year_yy text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_yy     text := coalesce(p_year_yy, to_char(now() at time zone 'Asia/Kolkata', 'YY'));
  v_seq    int;
  v_number text;
  v_tries  int := 0;
begin
  if p_account_id is null then
    raise exception 'Job numbering needs the account the master shipment belongs to.';
  end if;
  if p_format is null or position('{seq' in p_format) = 0 then
    raise exception 'Job number format "%" has no {seq6} or {seq} placeholder (tenant_config job.number_format).', p_format;
  end if;
  loop
    insert into public.job_number_counters as c (account_id, year_yy, last_seq)
    values (p_account_id, v_yy, 1)
    on conflict (account_id, year_yy)
      do update set last_seq = c.last_seq + 1, updated_at = now()
    returning c.last_seq into v_seq;
    v_number := public.format_job_number(p_format, v_yy, v_seq);
    exit when not exists (
      select 1 from public.master_shipments m where m.account_id = p_account_id and m.job_number = v_number);
    v_tries := v_tries + 1;
    if v_tries > 10000 then
      raise exception 'Job numbering for % / % found no free number after 10000 tries.', p_account_id, v_yy;
    end if;
  end loop;
  return v_number;
end $$;
comment on function public.next_job_number(uuid, text, text) is
  'TRZ-271 · next job number for (account, yy) in the given format; skips numbers already on a master of the account. Runs as the caller: RLS and the dom139 write gates decide whose series can move.';
revoke all on function public.next_job_number(uuid, text, text) from public;
grant execute on function public.next_job_number(uuid, text, text) to authenticated, service_role;

-- ── 3 · the column, and every master that already exists ──────────────────────────────────────────────────────────
alter table public.master_shipments add column if not exists job_number text;
comment on column public.master_shipments.job_number is
  'TRZ-271 · 1A-LR-023 · OQ-018 · the job number, the master-level system reference vendors quote. Issued by trz_master_shipment_job_number() on insert from the tenant''s job.number_format; never changes once issued; unique per account. Not the LR number and not the MAWB.';

do $$
declare
  r record;
  v_format text;
begin
  for r in
    select m.id, m.account_id, m.created_at from public.master_shipments m
     where m.job_number is null
     order by m.account_id, m.created_at, m.id
  loop
    v_format := coalesce(
      (select tc.value #>> '{}' from public.tenant_config tc where tc.account_id = r.account_id and tc.key = 'job.number_format'),
      'JOB/{yy}/{seq6}');
    update public.master_shipments
       set job_number = public.next_job_number(r.account_id, v_format, to_char(r.created_at at time zone 'Asia/Kolkata', 'YY'))
     where id = r.id;
  end loop;
end $$;

alter table public.master_shipments alter column job_number set not null;
alter table public.master_shipments drop constraint if exists master_shipments_job_number_chk;
alter table public.master_shipments add constraint master_shipments_job_number_chk check (length(trim(job_number)) > 0);
-- THE UNIQUENESS RULE. mas_job_number.test.sql fails if this index goes.
create unique index if not exists master_shipments_account_job_number_uniq
  on public.master_shipments (account_id, job_number);

-- ── 4 · the trigger: issue on insert, refuse any change after ──────────────────────────────────────────────────────
create or replace function public.trz_master_shipment_job_number()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_format text;
begin
  if tg_op = 'INSERT' then
    if new.job_number is not null then
      if current_user in ('authenticated', 'anon') then
        raise exception using errcode = '42501',
          message = 'A master shipment''s job number is issued by the system; it cannot be supplied.',
          hint = 'Insert the master without job_number. A data migration supplies one as service_role.';
      end if;
      return new;
    end if;
    v_format := coalesce(
      (select tc.value #>> '{}' from public.tenant_config tc where tc.account_id = new.account_id and tc.key = 'job.number_format'),
      'JOB/{yy}/{seq6}');
    new.job_number := public.next_job_number(
      new.account_id, v_format, to_char(coalesce(new.created_at, now()) at time zone 'Asia/Kolkata', 'YY'));
    return new;
  end if;

  -- UPDATE
  if new.job_number is distinct from old.job_number then
    raise exception using errcode = '42501',
      message = format('Job number %s never changes once issued.', old.job_number),
      hint = 'TRZ-271: the job number is the reference vendors quote; correct the master''s other fields instead.';
  end if;
  return new;
end $$;
comment on function public.trz_master_shipment_job_number() is
  'TRZ-271 · issues master_shipments.job_number on insert through next_job_number (as the inserting seat) and refuses any later change to it, for every role.';
revoke all on function public.trz_master_shipment_job_number() from public;

drop trigger if exists trz_master_shipment_job_number_trg on public.master_shipments;
create trigger trz_master_shipment_job_number_trg
  before insert or update on public.master_shipments
  for each row execute function public.trz_master_shipment_job_number();
