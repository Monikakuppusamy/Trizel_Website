-- dom131 · FIN · a consolidated invoice reversed in full by a credit note no longer holds its period slot.
--
-- THE DEFECT (finance audit A2, P0-1, lead-verified against the code). A consolidated customer cannot be billed
-- individually (invoiceService.generateIndividual refuses it, a business rule this file does not touch), so a
-- consolidated invoice that is reversed in full has exactly one way back to billing: consolidate the same customer,
-- period and route again. Two things stopped that.
--   (a) generateConsolidated() chose its LRs with `not exists (select 1 from invoice_lr_links ...)` and ignored
--       released_at, so the LRs a full credit note had released (dom017 §6b) were never offered again. That is a
--       code fix in invoiceService.ts, made beside this file: the query now reads released_at is null, the rule
--       assertNotLinked() already applied on the individual path.
--   (b) THIS FILE. dom013 put a partial unique index on customer_invoices,
--           customer_invoices_one_consolidated_per_period
--             on (account_id, billing_customer_id, period_start, period_end, origin_state, destination_state)
--             where kind = 'consolidated' and status <> 'cancelled'
--       and a credit note never changes the invoice it reverses (the invoice stays 'issued' and is sealed by dom121),
--       so a fully credited invoice still occupied the slot and the replacement was refused with
--       DuplicateConsolidatedInvoiceError.
--
-- WHAT "FREE" MEANS. A slot is held by a consolidated invoice that is not cancelled and has NOT been reversed in full.
-- Reversed in full = an ISSUED credit note of scope 'full' exists against it AND the issued credit notes against it have credited
-- at least its whole grand total (invoice_credited_paise(o.id) >= o.grand_total_paise). Both halves are needed:
--   * the scope flag alone is a column a seat can write, so a note that credits almost nothing (or only the taxable value and no
--     GST) would free a slot while the invoice still owes money;
--   * the money alone would free the slot for an invoice credited to the last paisa by several PARTIAL notes, which released no
--     LR, so a replacement would bill shipments that are still linked to the first invoice.
-- Why the grand total is now an exact test and not a rounding hazard: dom134 refuses to issue a scope-'full' credit note unless
-- it credits EVERY line of the invoice to the last paisa, taking for the last credit of each line exactly the tax that line has
-- left, so any full note that issues ends precisely on the invoice's grand total (it can neither fall a paisa short nor go a paisa
-- over). What dom134 does NOT promise is that every invoice can be completed: an invoice credited in several partial pieces at a
-- rate where each piece rounds its tax up can be left with a negative remainder tax that no full note can carry, so it can never
-- be fully reversed and its slot stays held (known limit and follow-up, stated in dom134's header). A draft full note holds the
-- slot (a proposal), and so does a partial one (the invoice still stands, its LRs stay linked).
--
-- BEFORE DEPLOYING, run this read-only query on production (it is also saved as production-checks/3_credit_note_residue.sql):
--     select ci.invoice_number from public.customer_invoices ci
--      where ci.kind = 'consolidated'
--        and exists (select 1 from public.credit_notes cn where cn.customer_invoice_id = ci.id and cn.scope = 'full' and cn.status = 'issued')
--        and public.invoice_credited_paise(ci.id) < ci.grand_total_paise;
-- Zero rows: nothing to do. Any row is a full reversal issued BEFORE dom134 that ended a paisa short of the grand total by per-line
-- rounding: the invoice shows that paisa owed for ever and its slot stays held. That is the safe direction (nothing is freed that
-- should not be); it is reported, not repaired by this migration.
--
-- THE DESIGN, AND WHY NOT THE OBVIOUS ONE. An index predicate cannot see another table, so "not fully credited" cannot
-- be written into the index. Two designs can keep the guarantee:
--   1. A marker column on customer_invoices (say superseded_at), set when the full credit note is issued, with the
--      index predicate extended to `and superseded_at is null`. Rejected. dom121 seals an issued invoice over the WHOLE
--      ROW (to_jsonb comparison; only last_modified and a set-once irn may change), so the marker would need its own
--      exemption in customer_invoices_seal_guard. That is a hole punched in the seal, and a looser one than it looks:
--      the credit note's issue path runs as an ordinary invoices.create seat, so the same seat could stamp the marker
--      on ANY issued invoice, with or without a credit note, and silently free its slot. Closing that needs a second
--      trigger proving a full credit note exists, which is the check this file makes anyway, plus a new column, a
--      changed seal function and a re-generated type surface.
--   2. THIS FILE: drop the index, enforce the same rule in a BEFORE trigger that reads the credit notes. The seal is
--      untouched (nothing is written to an issued invoice, ever), no column is added, and the exemption is derived from
--      the credit note itself, so it cannot be stamped on an invoice that has no such credit note.
--
-- WHAT THE TRIGGER GIVES UP, AND HOW IT MAKES IT GOOD. A unique index holds under any interleaving and any isolation level;
-- a trigger that selects does not, unless two writers for one key are serialised AND each sees the other's committed row.
--   * SERIALISED: each check takes a transaction-scoped advisory lock on a hash of the key (account, customer, period start
--     and end, origin, destination) BEFORE it looks. Two concurrent inserts for one key queue on the lock; the second then
--     reads the first's committed row and is refused. Different keys do not contend. The key is built by
--     public.customer_invoices_slot_lock_key(), a function of its own so that a test can take the same lock from a second
--     connection and prove the trigger waits for it.
--   * SEEING THE OTHER ROW: that needs a fresh snapshot for the select after the lock is acquired, which READ COMMITTED gives
--     and REPEATABLE READ and SERIALIZABLE do not (their snapshot predates the wait, measured: two concurrent inserts for one
--     key both committed at those levels). So the trigger FAILS CLOSED: above READ COMMITTED it refuses the write
--     with FN018 and says why, instead of passing a check it cannot make. The platform and the domestic services run at the
--     default, READ COMMITTED; a caller that insists on a stricter level for an insert into a consolidated invoice has to
--     take it at READ COMMITTED.
-- The refusal is raised as unique_violation (23505) naming the OLD constraint, customer_invoices_one_consolidated_per_period,
-- so the one place that translates it (invoiceService.insertDraft -> DuplicateConsolidatedInvoiceError) and every caller that
-- matches the constraint name keep working unchanged.
--
-- WHAT THIS DOES NOT COVER, STATED BECAUSE IT IS REAL. The trigger reads credit_notes as the caller. Until dom134, an issued
-- credit note could be cancelled or deleted by any invoices.create seat, which would bring a superseded invoice back to life
-- beside its replacement. dom134 seals issued credit notes (no delete, no change except last_modified and a set-once irn;
-- draft rows only may be edited, cancelled or deleted), which closes that. A seat that cannot read credit_notes sees no full
-- credit note and the trigger refuses (fail closed), never frees.
--
-- SECURITY. SECURITY INVOKER, search_path pinned, like every guard in dom017/dom018/dom121. No new table, no new grant,
-- no policy change, so the write-gate census and the TRUNCATE census (dom129) have nothing new to cover.
--
-- ORDER OF TRIGGERS on customer_invoices (fire in name order): customer_invoices_lifecycle_guard (FN006),
-- customer_invoices_one_live_consolidated (this file), customer_invoices_seal_guard (FN013). This one fires only on
-- INSERT and on a change to a key column, so the draft -> issued UPDATE, which changes none of them, never reaches it,
-- and an UPDATE of an issued row that tries to move the key is refused by the seal as before.
--
-- RE-RUNNABLE: drop index if exists, create or replace, drop trigger if exists. Applying it twice leaves the schema as
-- the first apply did.
--
-- RANGE ORDER (rule 9): references public.customer_invoices (013) and public.credit_notes (017). Both LOWER than 131.
--
-- ROLLBACK. The per-file reverse of this file drops the function and, with it, the trigger, and then RECREATES the dom013 unique
-- index from dom013's own text (the generator restores an index an earlier file owns and this file dropped). The recreation is
-- guarded: if a database has meanwhile used the feature, so that a fully credited invoice and its live replacement both
-- exist for one key, the old rule cannot hold for those rows, the CREATE UNIQUE INDEX fails, and the reverse stops with a
-- message naming the problem and rolls back as a whole, leaving this file's trigger in place. In that state the only real option
-- is to LEAVE THIS MIGRATION IN PLACE: both invoices are issued, an issued invoice can be neither cancelled (FN006) nor edited
-- (FN013), and no seat can undo the credit note that freed the slot (dom134). Only the database owner could act, by DDL, and
-- would be deciding which of the two invoices to destroy; that is not a rollback step.
-- Between the reverse and a successful index there is never a state with neither guard: the reverse is one transaction.
--
drop index if exists public.customer_invoices_one_consolidated_per_period;

-- the advisory-lock key for one slot; shared by the trigger below and by the tests that hold the same lock from a second connection
create or replace function public.customer_invoices_slot_lock_key(
  p_account_id uuid, p_billing_customer_id uuid, p_period_start date, p_period_end date, p_origin_state text, p_destination_state text)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select hashtextextended(
    'customer_invoices_one_consolidated_per_period|' || p_account_id::text || '|' || p_billing_customer_id::text || '|'
    || p_period_start::text || '|' || p_period_end::text || '|' || p_origin_state || '|' || p_destination_state, 0)
$$;
comment on function public.customer_invoices_slot_lock_key(uuid, uuid, date, date, text, text) is
  'dom131 · the pg_advisory_xact_lock key of one consolidated-invoice slot (customer, period, route). Used by customer_invoices_one_live_consolidated().';
grant execute on function public.customer_invoices_slot_lock_key(uuid, uuid, date, date, text, text) to authenticated, service_role;

create or replace function public.customer_invoices_one_live_consolidated()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_clash record;
begin
  if new.kind <> 'consolidated' or new.status = 'cancelled' then
    return new;
  end if;

  -- an UPDATE that leaves the key alone (draft -> issued, a last_modified touch) cannot create a clash
  -- (nested, not `tg_op = 'UPDATE' and old...`: SQL does not promise to stop at the first false operand, and OLD is
  -- unassigned in an INSERT)
  if tg_op = 'UPDATE' then
    if (old.account_id, old.kind, old.billing_customer_id, old.period_start, old.period_end, old.origin_state, old.destination_state)
       is not distinct from
       (new.account_id, new.kind, new.billing_customer_id, new.period_start, new.period_end, new.origin_state, new.destination_state) then
      return new;
    end if;
  end if;

  -- fail closed: the check below needs a fresh snapshot after the lock is granted, which only READ COMMITTED provides
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'customer_invoices: the one-live-consolidated-invoice rule can only be enforced at READ COMMITTED, and this transaction runs at %; run the write at READ COMMITTED',
      current_setting('transaction_isolation') using errcode = 'FN018';
  end if;

  -- serialise writers for this key until the transaction ends, so the select below cannot miss an uncommitted twin
  perform pg_advisory_xact_lock(public.customer_invoices_slot_lock_key(
    new.account_id, new.billing_customer_id, new.period_start, new.period_end, new.origin_state, new.destination_state));

  select o.id, o.invoice_number into v_clash
    from public.customer_invoices o
   where o.id <> new.id
     and o.account_id = new.account_id
     and o.billing_customer_id = new.billing_customer_id
     and o.kind = 'consolidated'
     and o.status <> 'cancelled'
     and o.period_start = new.period_start
     and o.period_end = new.period_end
     and o.origin_state = new.origin_state
     and o.destination_state = new.destination_state
     -- reversed in full = an ISSUED full credit note AND the whole grand total credited by issued notes (see the header). A draft,
     -- a partial note holds it, and a full note frees it only once the grand total is credited (which dom134 guarantees of every issued full note).
     and not (
       exists (select 1 from public.credit_notes cn
                where cn.customer_invoice_id = o.id and cn.scope = 'full' and cn.status = 'issued')
       and public.invoice_credited_paise(o.id) >= o.grand_total_paise
     )
   limit 1;

  if found then
    raise exception 'customer_invoices: a live consolidated invoice (%) already exists for this customer, period % to % and route % to %; credit it in full before billing the period again',
      coalesce(v_clash.invoice_number, v_clash.id::text), new.period_start, new.period_end, new.origin_state, new.destination_state
      using errcode = '23505', constraint = 'customer_invoices_one_consolidated_per_period';
  end if;
  return new;
end $$;
comment on function public.customer_invoices_one_live_consolidated() is
  'dom131 · one LIVE consolidated invoice per customer, period and route. Live = not cancelled and not reversed in full (an ISSUED full credit note AND the whole grand total credited by issued notes; a draft or partial note holds the slot; dom134 guarantees that every issued full note credits the whole grand total). Replaces the dom013 partial unique index, which could not see credit_notes. Serialised per key by an advisory lock; refuses (FN018) below READ COMMITTED. Raises 23505 naming customer_invoices_one_consolidated_per_period.';

drop trigger if exists customer_invoices_one_live_consolidated on public.customer_invoices;
create trigger customer_invoices_one_live_consolidated
  before insert or update of account_id, kind, billing_customer_id, period_start, period_end, origin_state, destination_state
  on public.customer_invoices
  for each row execute function public.customer_invoices_one_live_consolidated();
