-- dom100 · TRZ-OPS10 · AT-FIN-017 · the draft discard becomes a route, so the registry has to say so.
--
-- `invoiceService.cancelDraft()` was written in wave 1 and never reached a caller. Measured on the
-- tree before this wave: zero routes, zero screens, zero tests referenced it, while its exact twin
-- `creditNoteService.cancelDraft()` has had `POST /fin/credit-notes/:id/cancel` (routes/fin2.ts)
-- and an integration test since wave 5. `POST /fin/invoices/:id/cancel` closes that.
--
-- WHY THIS MIGRATION EXISTS AT ALL, GIVEN THE ROUTE NEEDS NO SCHEMA. `customer_invoices` already
-- carries `cancelled_at` and `cancel_reason` (dom013), and the AT-PLT-015 census derives the path
-- key `re:/fin/invoices/(` from the `new RegExp` line in routes/fin.ts - the SAME key PRINT and
-- ISSUE produce, because the scanner captures up to the first `$`. So the new route is registered
-- the moment it is written, and its permission set is already right: `cancelDraft` asserts
-- invoiceService's CREATE_PERMISSIONS, which is exactly the `{invoices.create,invoices.admin}` the
-- row records.
--
-- What was NOT right is the note. Migration dom063 describes that row as "Issue a draft: it takes
-- its number and becomes a document" - one act, in a table whose stated purpose is to be the one
-- place a reader can see what a surface does and what it requires. A second act arriving under the
-- same key silently is precisely the drift the census exists to prevent, one level up: the census
-- checks the key and the permissions, and nothing checks that the prose still describes the file.
--
-- RULE 16 · THE GRANT LIST, NOT THE NAME. Measured on the clean-room database, not assumed:
--     invoices.create  -> customer, lsp_account_manager, lsp_accounts, lsp_billing_specialist, lsp_owner
--     invoices.admin   -> invoice_admin, owner
-- `customer` holds `invoices.create`. A customer principal's session carries its own account_id, so
-- has_permission and RLS both answer honestly and it reaches no invoice of ours - but it would have
-- reached the ROUTE, and "0 rows on your side of a tenant boundary" reads exactly like "you have no
-- invoices". routes/fin.ts closes that at the door with DESK_PERSONAS (a decision an earlier lane
-- made for this whole file after measuring the same thing on `/fin/invoices`), and the new route
-- sits behind it. Recorded here because the permission alone does not carry that fact.
--
-- WHAT THIS MIGRATION DOES NOT TOUCH. `customer_invoices_lifecycle_guard` (dom017, FN006) stands
-- unchanged. `issued -> cancelled` is refused by Postgres, not by the route; the route forwards
-- that refusal rather than pre-empting it, and the screen offers the control only on a draft
-- because the act is meaningless on an issued invoice - not because it is guarding a copy of a
-- rule that lives in the database.

update public.trz_write_paths
   set note = 'Two acts under one key (the census captures the path up to the first `$`, so /issue '
              'and /cancel are the same path_key): ISSUE a draft, which takes its number and becomes '
              'a document; or CANCEL a draft, which discards it and releases its invoice_lr_links so '
              'the LRs can be billed again. Both assert invoiceService CREATE_PERMISSIONS. Cancel '
              'applies to a DRAFT only - issued -> cancelled raises FN006 in the database (dom017), '
              'and the instrument for an issued invoice is a credit note (CGST Act s.34). '
              'routes/fin.ts refuses a customer principal at the door (DESK_PERSONAS) because '
              '`customer` holds invoices.create and would otherwise be answered with an empty list '
              'rather than a refusal.'
 where path_key = 're:/fin/invoices/('
   and method   = 'POST'
   and command  = '';

comment on column public.customer_invoices.cancel_reason is
  'Why a DRAFT was discarded, required by POST /fin/invoices/:id/cancel and never defaulted by the server: it is the only record of why the draft stopped existing, and "no reason given" written by the API is indistinguishable from a reason nobody typed. Never set on an issued invoice - FN006 refuses that transition (dom017); an issued invoice is corrected by a credit note.';
