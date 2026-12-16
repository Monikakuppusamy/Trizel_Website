-- TRZ-WEB-OPS · 032 · LR numbering · ASM-10 · BLIS/{branch}/{yy}/{seq6} (docs/14)
--
-- One counter per (account, branch, two-digit year); the branch is the origin airport code (ASM-10:
-- "branch from origin airport code"). The FORMAT is tenant configuration (tenant_config key
-- lr.number_format, registered in packages/domain/src/opsConfig.ts); this migration only counts and
-- formats, so when BLIS samples arrive (AT-OPS-016) the configured string changes, not the schema.
--
-- Re-issue safety: a number already present on house_records for the account is skipped, so a seeded
-- or migrated LR never collides with the counter (the seed starts the demo counter after its fixtures).
--
-- Conventions: docs/isolation-convention.md. The primary key is account-leading; the four policies
-- make the counter reachable only by members of the account, so `security invoker` is enough: a
-- session cannot advance another tenant's counter (pgTAP NUM-08).

create table if not exists public.lr_number_sequences (
  account_id   uuid not null references public.accounts(id) on delete cascade,
  branch_code  text not null,
  year_yy      text not null,
  last_seq     int  not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (account_id, branch_code, year_yy),
  constraint lr_number_sequences_branch_chk check (branch_code = upper(trim(branch_code)) and length(branch_code) > 0),
  constraint lr_number_sequences_seq_chk check (last_seq >= 0)
);
comment on table public.lr_number_sequences is
  'ASM-10 LR numbering counters, one per (account, branch, yy). Advanced only through next_lr_number().';

alter table public.lr_number_sequences enable row level security;
create policy "lr_number_sequences_select_policy" on public.lr_number_sequences
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_number_sequences_insert_policy" on public.lr_number_sequences
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_number_sequences_update_policy" on public.lr_number_sequences
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_number_sequences_delete_policy" on public.lr_number_sequences
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.lr_number_sequences to authenticated, service_role;

-- Pure formatter: {branch} {yy} {seq6} (zero-padded to six) and {seq} (unpadded). Nothing else is
-- interpreted, so a configured format can carry any literal prefix or separators.
create or replace function public.format_lr_number(p_format text, p_branch text, p_yy text, p_seq int)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(replace(p_format, '{branch}', p_branch), '{yy}', p_yy),
                 '{seq6}', lpad(p_seq::text, 6, '0')),
                 '{seq}', p_seq::text)
$$;
comment on function public.format_lr_number(text, text, text, int) is
  'ASM-10 · substitutes {branch}, {yy}, {seq6}, {seq} into a configured LR number format. Pure.';
grant execute on function public.format_lr_number(text, text, text, int) to authenticated, service_role;

-- Advance the counter for (account, branch, yy) and return the formatted, unused number.
-- p_year_yy defaults to the current date's two-digit year in the session calendar; CreateDraftLR
-- passes the LR date's year explicitly so the server's clock never decides a document's year.
create or replace function public.next_lr_number(
  p_account_id uuid,
  p_branch_code text,
  p_format text default 'BLIS/{branch}/{yy}/{seq6}',
  p_year_yy text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_branch text := upper(trim(coalesce(p_branch_code, '')));
  v_yy     text := coalesce(p_year_yy, to_char(current_date, 'YY'));
  v_seq    int;
  v_number text;
  v_tries  int := 0;
begin
  if length(v_branch) = 0 then
    raise exception 'LR numbering needs a branch code: the origin airport of the LR (ASM-10).';
  end if;
  if p_format is null or position('{seq' in p_format) = 0 then
    raise exception 'LR number format "%" has no {seq6} or {seq} placeholder (tenant_config lr.number_format).', p_format;
  end if;
  loop
    insert into public.lr_number_sequences as s (account_id, branch_code, year_yy, last_seq)
    values (p_account_id, v_branch, v_yy, 1)
    on conflict (account_id, branch_code, year_yy)
      do update set last_seq = s.last_seq + 1, updated_at = now()
    returning s.last_seq into v_seq;
    v_number := public.format_lr_number(p_format, v_branch, v_yy, v_seq);
    exit when not exists (
      select 1 from public.house_records h where h.account_id = p_account_id and h.lr_number = v_number);
    v_tries := v_tries + 1;
    if v_tries > 10000 then
      raise exception 'LR numbering for % / % / % found no free number after 10000 tries.', p_account_id, v_branch, v_yy;
    end if;
  end loop;
  return v_number;
end $$;
comment on function public.next_lr_number(uuid, text, text, text) is
  'ASM-10 · next LR number for (account, branch, yy) in the configured format; skips numbers already on house_records. Runs as the caller: RLS decides whose counter can move.';
grant execute on function public.next_lr_number(uuid, text, text, text) to authenticated, service_role;
