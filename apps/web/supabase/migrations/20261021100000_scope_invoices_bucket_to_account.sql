/*
 * -------------------------------------------------------
 * Scope the `invoices` storage bucket to the owning account
 *
 * PROBLEM
 *   20251002133832_create_invoices_storage_bucket.sql created four policies
 *   (invoices_upload, invoices_select, invoices_update, invoices_delete) whose
 *   only condition was `bucket_id = 'invoices' AND auth.uid() IS NOT NULL`.
 *   Any signed-in user of any tenant could list, read, overwrite, plant and
 *   delete any tenant's invoice files.
 *
 * PATH CONVENTION (the only end-user writer, upload-actions.ts)
 *   {account_id}/{yyyy-mm-dd}/{timestamp}-{random}.{ext}
 *   The first segment is the owning account id. It is written before the
 *   invoices row exists, so an INSERT policy cannot resolve the owner through
 *   the table; the path is the only thing available, and the same helper the
 *   shipment-documents and po-documents buckets use reads it.
 *
 * NEW RULES (first path segment = account id, via kit.get_storage_path_account_id)
 *   read    invoices.view     on that account
 *   insert  invoices.process  on that account (the gate uploadInvoiceFilesAction asserts)
 *   update  invoices.process  on that account, before and after
 *   delete  can_manage_invoices(): process, approve, admin or owner.
 *   A path whose first segment is not a uuid resolves to NULL, and every
 *   permission test on NULL is false: such an object is invisible to every end
 *   user.
 *
 * EFFECTIVE RULES
 *   For UPDATE and DELETE, Postgres applies the SELECT policy as well whenever
 *   the WHERE clause reads a column of the table, with or without RETURNING.
 *   For INSERT ... RETURNING the SELECT policy applies to the returned row.
 *   So, in effect:
 *     upload  = invoices.process AND invoices.view   (when the row is read back)
 *     update  = invoices.process AND invoices.view
 *     delete  = can_manage_invoices() AND invoices.view
 *   How the storage API really shapes its queries was NOT verified. The test
 *   assertions for update and delete count affected rows with RETURNING, so
 *   they show the combined effect; the without-RETURNING case follows from the
 *   Postgres rule above and is not separately tested. Every seeded role that
 *   holds process, approve or admin also holds view, so no seeded role breaks.
 *   A CUSTOM role that holds one of those without invoices.view would fail
 *   uploads and deletes (precondition Q5 looks for such roles).
 *
 * DELETE IS WIDER THAN INSERT, AND STILL LEAVES ORPHANS
 *   The invoices TABLE lets any member delete the row (invoices_delete is
 *   membership-only), and deleteInvoiceAction removes the file first and
 *   ignores a storage error. can_manage_invoices() is wider than process so an
 *   approver deleting an invoice takes the file with it. It does NOT cover every
 *   seat. These seats can still delete the invoices ROW, but their storage
 *   remove matches 0 rows, no error is raised, and the file stays behind as an
 *   orphan:
 *     - seats with no invoices permission, including (measured on the seeded
 *       roles): lsp_airport_staff, lsp_delivery_staff, lsp_driver,
 *       lsp_operations_manager, lsp_viewer, member,
 *       shipper_operations_coordinator, shipper_procurement_manager,
 *       subcontractor; custom roles may add more;
 *     - view-only seats: invoice_viewer, shipper_auditor, partner, vendor,
 *       lsp_management.
 *
 * WHAT THIS MIGRATION DOES NOT CLOSE (confused deputy and related, OPEN)
 *   These policies close DIRECT access through the storage API (an end user
 *   reading, listing, overwriting, planting or deleting another tenant's
 *   object). The routes below are OPEN and NOT fixed by this migration; a
 *   companion change is being prepared and must land with it.
 *     - supabase/functions/process-invoice takes storagePath, invoiceId and
 *       accountId from the request body, checks no caller, and downloads
 *       whatever path it is given with the service role.
 *     - process-pending-invoices forwards file_path of every 'received' invoice
 *       row of every tenant to process-invoice.
 *     - retryProcessingAction (upload-actions.ts) sends the file_path of an
 *       invoice row to process-invoice. Write variant: an LSP user can call it
 *       on a shipper's invoice, and the service role then overwrites that
 *       invoice's status and extracted_data.
 *     - invoices_insert and invoices_update are membership-only
 *       (20250617120013_comprehensive_schema_fixes.sql), so any member can
 *       rewrite invoices.file_path, and a tenant can insert an invoices row of
 *       its own whose file_path is another tenant's object path.
 *     - system_audit_log is readable cross-tenant: system_audit_log_select lets
 *       any invoices.admin holder on ANY account read every tenant's rows,
 *       including deleted-invoice snapshots that contain file_path and
 *       extracted_data.
 *   Service role bypasses RLS, so nothing here constrains those downloads.
 *
 * WHO IS UNAFFECTED BY THE POLICIES
 *   Service role bypasses RLS: process-invoice (download), process-pending-invoices
 *   (invokes process-invoice), and any dashboard or script using the service key.
 *   No other code reads or writes this bucket as an end user. LSP users get no
 *   DIRECT storage access to a shipper's invoice files: the application reads
 *   the invoice ROW for them (invoices_vendor_view, canLspAccessInvoice), never
 *   the original file.
 *
 * NO LEGACY FALLBACK, ON PURPOSE
 *   An object with no account-id prefix is not reachable by an end user. A
 *   fallback that resolves the owner through invoices.file_path = name would
 *   let a member of any tenant claim another tenant's legacy object by writing
 *   that path into an invoices row of their own (invoices_update lets a member
 *   set file_path). Leaving the fallback out keeps the DIRECT storage route
 *   closed for such a row; see the open list above for the routes that are
 *   not. The survey found no writer that produces such a path, and the only
 *   end-user operation on an existing object is the best-effort remove in
 *   deleteInvoiceAction, which ignores a storage error.
 *
 * PRECONDITION (read-only, run on PRODUCTION in the Supabase SQL editor BEFORE applying)
 *   The counters below use the policies' OWN resolution
 *   (kit.get_storage_path_account_id), not a look-alike regex, so a path the
 *   policy cannot resolve is counted however it is spelled.
 *   Go/no-go, on POSITIVE evidence only: apply only if ALL of these hold:
 *     Q0  shows rolsuper = true OR rolbypassrls = true (the role running the
 *         check can see every row; without that, every count below is blind)
 *     Q1  objects_total > 0 (a live customer with zero files means the check
 *         is blind, not clean) AND unresolvable_by_policy = 0 AND
 *         no_such_account = 0 AND no_seat_can_view = 0
 *     Q3  = 0
 *     Q4  first select returns t | t (the helper is executable by authenticated
 *         and storage.objects has RLS on), and the second select shows the OLD
 *         policy text before applying ((auth.uid() IS NOT NULL) in qual and in
 *         with_check) or the NEW text after applying (qual / with_check
 *         reference kit.get_storage_path_account_id)
 *     Q5a and Q5b return no rows
 *   If a counter is above 0, the listing queries show the rows: Q2a for
 *   unresolvable_by_policy, Q2b for no_such_account, Q2c for no_seat_can_view
 *   (a personal account, which has no membership rows, lands here), Q3b for Q3.
 *   Those files need a one-off service-role re-path (or an explicit decision)
 *   first, because after this migration no end user can reach them. A
 *   ghost-account object is counted by both no_such_account and no_seat_can_view.
 *   For a Q3 row: its object stays reachable only to seats of the PREFIX's
 *   account that hold invoices.view, not to the row's own account and not to any
 *   seat of another account. Q2d lists prefixed objects with no invoice row of
 *   that account (orphans): informational, not a no-go.
 *   Remaining limits, stated honestly:
 *     - A role that does not bypass RLS sees fewer rows (possibly none) in
 *       storage.objects, public.invoices and public.account_role_permissions,
 *       and turns every counter into a vacuous 0 while stranded files exist.
 *       That is why Q0 and objects_total > 0 are required. Q3 (public.invoices)
 *       and Q5a (public.account_role_permissions) need the bypass as much as Q1.
 *     - The queries run as the SQL-editor role while the policies run as the end
 *       user; only reachability under invoices.view is measured (upload needs
 *       invoices.process and delete needs can_manage_invoices on top, so a path
 *       can pass here and still be refused to a particular seat).
 *     - A seat that has a membership row is assumed to be a real, active user.
 *
 *   -- Q0: who is running this check (must show rolsuper or rolbypassrls = true)
 *   select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user;
 *   -- Q1
 *   with o as (select name, kit.get_storage_path_account_id(name) as acc from storage.objects where bucket_id='invoices')
 *   select count(*) as objects_total,
 *     count(*) filter (where acc is null) as unresolvable_by_policy,
 *     count(*) filter (where acc is not null and not exists (select 1 from public.accounts a where a.id=o.acc)) as no_such_account,
 *     count(*) filter (where acc is not null and not exists (select 1 from public.accounts_memberships m where m.account_id=o.acc and public.has_permission(m.user_id, o.acc, 'invoices.view'::public.app_permissions))) as no_seat_can_view
 *   from o;
 *   -- Q2a: unresolvable_by_policy
 *   select name, created_at from storage.objects where bucket_id='invoices'
 *     and kit.get_storage_path_account_id(name) is null order by created_at limit 50;
 *   -- Q2b: no_such_account
 *   select o.name, o.created_at from storage.objects o where o.bucket_id='invoices'
 *     and kit.get_storage_path_account_id(o.name) is not null
 *     and not exists (select 1 from public.accounts a where a.id=kit.get_storage_path_account_id(o.name)) order by o.created_at limit 50;
 *   -- Q2c: no_seat_can_view
 *   select o.name, o.created_at from storage.objects o where o.bucket_id='invoices'
 *     and kit.get_storage_path_account_id(o.name) is not null
 *     and not exists (select 1 from public.accounts_memberships m where m.account_id=kit.get_storage_path_account_id(o.name)
 *                     and public.has_permission(m.user_id, kit.get_storage_path_account_id(o.name), 'invoices.view'::public.app_permissions))
 *     order by o.created_at limit 50;
 *   -- Q2d: prefixed, account exists, no invoice row of that account (informational)
 *   select o.name, o.created_at from storage.objects o where o.bucket_id='invoices'
 *     and exists (select 1 from public.accounts a where a.id=kit.get_storage_path_account_id(o.name))
 *     and not exists (select 1 from public.invoices i where i.file_path=o.name and i.account_id=kit.get_storage_path_account_id(o.name))
 *     order by o.created_at limit 50;
 *   -- Q3: invoice rows whose stored path does not resolve to their own account
 *   select count(*) from public.invoices where file_path is not null and kit.get_storage_path_account_id(file_path) is distinct from account_id;
 *   -- Q3b: the rows behind Q3
 *   select id, account_id, file_path from public.invoices where file_path is not null and kit.get_storage_path_account_id(file_path) is distinct from account_id limit 50;
 *   -- Q4: the policies call kit.get_storage_path_account_id by OID, so what
 *   --     production needs is EXECUTE on that function for authenticated (the
 *   --     shipment-documents migration grants it), not USAGE on schema kit.
 *   --     The old and new policies share their names, so read qual / with_check.
 *   select has_function_privilege('authenticated','kit.get_storage_path_account_id(text)','execute') as authenticated_can_execute_helper,
 *          (select relrowsecurity from pg_class where oid='storage.objects'::regclass) as storage_objects_rls_on;
 *   select policyname, cmd, qual, with_check from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'invoices_%' order by 1;
 *   -- Q5a: custom roles that can manage invoices but cannot view them (expect 0 rows)
 *   select account_id, role_name from public.account_role_permissions group by 1,2
 *     having bool_or(permission in ('invoices.process','invoices.approve','invoices.admin')) and not bool_or(permission='invoices.view');
 *   -- Q5b: the same for system roles (expect 0 rows)
 *   select role from public.role_permissions group by 1
 *     having bool_or(permission in ('invoices.process','invoices.approve','invoices.admin')) and not bool_or(permission='invoices.view');
 *
 * SECURITY DEFINER: this migration defines none, but it relies on one.
 * has_permission() is an invoker function. can_manage_invoices() is an existing
 * SECURITY DEFINER function with search_path '' and is gated on auth.uid()
 * inside; it is used only by the DELETE policy.
 *
 * Rollback: docs/migrations-rollback/20261021100000_scope_invoices_bucket_to_account.down.sql
 * -------------------------------------------------------
 */

drop policy if exists "invoices_upload" on storage.objects;
drop policy if exists "invoices_select" on storage.objects;
drop policy if exists "invoices_update" on storage.objects;
drop policy if exists "invoices_delete" on storage.objects;

create policy "invoices_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'invoices'
    and public.has_permission(
      (select auth.uid()),
      kit.get_storage_path_account_id(name),
      'invoices.view'::public.app_permissions
    )
  );

create policy "invoices_upload"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'invoices'
    and public.has_permission(
      (select auth.uid()),
      kit.get_storage_path_account_id(name),
      'invoices.process'::public.app_permissions
    )
  );

create policy "invoices_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'invoices'
    and public.has_permission(
      (select auth.uid()),
      kit.get_storage_path_account_id(name),
      'invoices.process'::public.app_permissions
    )
  )
  with check (
    bucket_id = 'invoices'
    and public.has_permission(
      (select auth.uid()),
      kit.get_storage_path_account_id(name),
      'invoices.process'::public.app_permissions
    )
  );

create policy "invoices_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'invoices'
    and public.can_manage_invoices(kit.get_storage_path_account_id(name))
  );
