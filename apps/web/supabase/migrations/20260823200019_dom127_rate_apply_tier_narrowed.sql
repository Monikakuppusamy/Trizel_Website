-- dom127 · TRZ-195 · CR-36 · 1A-IAM-015 · applying a rate no longer admits shipments.view.
--
-- WHAT dom123 LEFT OPEN, AND WHY IT IS CLOSED NOW. dom123 gated INSERT and DELETE on lr_charge_lines and
-- lr_cost_lines with the apply tier of rateCardService (RATE_APPLY_PERMISSIONS), which included
-- shipments.view on the reading that applying an approved rate "cannot invent a number" (DEC-22). A policy
-- cannot tell an applied line from a typed one, so every seat that holds shipments.view and nothing wider
-- (lsp_driver, the airport and delivery seats, lsp_viewer, lsp_management and the platform `member` role)
-- could insert a charge or cost line with any amount, or delete one, directly, before the invoice is
-- generated from the lines. com_write_gates.test.sql pinned it as KNOWN AND LEFT OPEN.
--
-- CR-36 (decision register, 18 Oct 2026): DEC-22 governs how a rate is CHOSEN (exact lane over wildcard,
-- an ambiguous rate is an error, overrides are logged, auto-rating never blocks an LR). It says nothing
-- about who may write a line. The only caller of the apply routes is the commercial desk; the field app
-- never applies a rate; none of the seats above prices an LR. "Auto-rating never blocks an LR" still holds,
-- because creating an LR needs shipments.manage, which stays in the tier.
--
-- THE CHANGE. shipments.view comes out of the INSERT and DELETE arrays on both tables, which makes them
-- equal to LINE_PERMISSIONS (manual pricing) and to the new RATE_APPLY_PERMISSIONS. UPDATE is untouched:
-- it never admitted shipments.view. The write-path registry row for applying a rate (dom063) follows, so
-- the registry, the service and the database say the same thing.
--
-- WHO KEEPS IT: lsp_operations_manager and lsp_account_manager (shipments.manage), lsp_accounts and
-- lsp_billing_specialist (invoices.create), the owner. WHO LOSES IT: the seats listed above, and the
-- shipper-side roles that hold shipments.view without any of the three (shipper_auditor,
-- shipper_finance_controller, shipper_procurement_manager), which have no business pricing an LSP's LR.
-- Note for the customer role, unchanged here: it holds invoices.create, so it passes this gate on its OWN
-- account only; a customer membership on the LSP account is TRZ-174's boundary, not this file's.
--
-- TO PUT dom123's SETS BACK: re-run dom123's drop/create pairs for the four INSERT and DELETE policies, and set the
-- registry row below back to dom063 line 125's permissions and note. This
-- file's per-file reverse cannot do it for you: it only alters policies an earlier file owns (see that
-- file's header), the same position dom123's own reverse is in.

-- ── lr_charge_lines ──
drop policy if exists "lr_charge_lines_write_gate_insert" on public.lr_charge_lines;
create policy "lr_charge_lines_write_gate_insert" on public.lr_charge_lines
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage','invoices.create','invoices.admin'])));
drop policy if exists "lr_charge_lines_write_gate_delete" on public.lr_charge_lines;
create policy "lr_charge_lines_write_gate_delete" on public.lr_charge_lines
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage','invoices.create','invoices.admin'])));

-- ── lr_cost_lines ──
drop policy if exists "lr_cost_lines_write_gate_insert" on public.lr_cost_lines;
create policy "lr_cost_lines_write_gate_insert" on public.lr_cost_lines
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage','invoices.create','invoices.admin'])));
drop policy if exists "lr_cost_lines_write_gate_delete" on public.lr_cost_lines;
create policy "lr_cost_lines_write_gate_delete" on public.lr_cost_lines
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage','invoices.create','invoices.admin'])));

-- ── the write-path registry row for applying a rate (dom063 line 125) ──
update public.trz_write_paths
   set required_permissions = '{shipments.manage,invoices.create,invoices.admin}',
       note = 'Apply the rate card, or apply vendor rates. Narrowed by CR-36 (TRZ-195): the manual-pricing tier, so a seat holding shipments.view alone may not write a money line.'
 where path_key = 're:/com/lrs/(' and method = 'POST' and command = '';

-- Exactly one row now carries the narrowed set, or the migration stops: an UPDATE that matched nothing would
-- leave the registry disagreeing with the service and still report success.
do $$ begin
  if (select count(*) from public.trz_write_paths
       where path_key = 're:/com/lrs/(' and method = 'POST' and command = ''
         and required_permissions = '{shipments.manage,invoices.create,invoices.admin}') <> 1 then
    raise exception 'dom127: the write-path row for POST re:/com/lrs/( was not narrowed';
  end if;
end $$;
