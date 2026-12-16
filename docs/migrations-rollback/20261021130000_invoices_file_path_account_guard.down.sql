/*
 * ROLLBACK for 20261021130000_invoices_file_path_account_guard.sql
 * Drops only what that migration added (the trigger and its function).
 *
 * Rolling back reopens the confused-deputy hole: any member of a tenant can again
 * insert an invoice whose file_path is another tenant's object path, or rewrite
 * file_path on a row they can see, and the process-invoice function of that era
 * downloads it with the service role. Roll back only together with the previous
 * process-invoice function, and only to unblock a legitimate write that the guard
 * refuses (measure first: see the legacy-shape count in the PR description).
 */
drop trigger if exists invoices_guard_file_path on public.invoices;
drop function if exists public.guard_invoice_file_path ();
