-- =====================================================
-- Let a shipper update its own vendor relationships
--
-- Editing a vendor failed with:
--   new row violates row-level security policy for table "lsp_vendors" (42501)
--
-- Three triggers on vendor_relationships keep public.lsp_vendors, which belongs
-- to the LSP, in step:
--   * sync_vendor_to_lsp_vendors (AFTER INSERT OR UPDATE) mirrors an active row
--     whose vendor is an LSP account;
--   * sync_lsp_vendor_relationships (AFTER INSERT OR UPDATE) and
--     handle_vendor_relationship_deactivation (AFTER UPDATE, when vendor_status
--     changes) key on a vendor that is an LSP owner's PERSONAL account: they find
--     the LSP that person owns and add, or switch off, the shipper as a customer
--     in its lsp_vendors.
-- All three were created without SECURITY DEFINER, so they run as whoever
-- performed the write, and a shipper has no RLS grant on the LSP's table. The
-- first one raises, and the shipper's own update is rolled back with it.
--
-- This is not new. Any update leaving vendor_status = 'active' has always hit
-- it, which includes reactivating a vendor through updateVendorStatusAction.
-- It surfaced now only because Edit Vendor is the first screen that asks a
-- shipper to update one of these rows in the normal course of work.
--
-- The three sibling triggers on the same table that were written with
-- SECURITY DEFINER — auto_assign_vendor_rate_cards, sync_vendor_to_customer_relationship
-- and auto_link_lsp_to_vendor_relationship — do not have this problem, which is
-- what makes the omission look accidental rather than deliberate.
--
-- Why elevating these is safe, given the standing warning about SECURITY DEFINER:
--   * They return TRIGGER. Postgres will not let a user call them directly, so
--     the only way to reach them is to write a vendor_relationships row.
--   * The rows they write are keyed by NEW, and RLS on vendor_relationships
--     already decides which rows a caller may write.
--   * For sync_vendor_to_lsp_vendors this only stops the mirror from failing.
--     Its upsert also sets is_active = true and vendor_code = NEW.vendor_code on
--     an existing row, so a shipper's edit switches back on a mirror row the LSP
--     switched off and overwrites its code. Nothing reads lsp_vendors.is_active
--     today (the lsp_vendor_relationships view filters on the relationship's own
--     status), so that has no visible effect.
--   * For the other two it does widen what a shipper's write does, and that is
--     intended. validate_vendor_relationship runs as the caller, so a shipper that
--     cannot see the owner's LSP leaves the row on the owner's personal account;
--     running as the shipper, these two then found no LSP and did nothing, so the
--     LSP's customer list followed only the vendor's own edits. Now a shipper's
--     edit and deactivation keep it in step the same way
--     (vendor-sync-triggers-definer.test.sql SYN-12..15).
--
-- search_path is pinned to '' at the same time. All three bodies already
-- schema-qualify every reference (public.accounts, public.lsp_vendors), so this
-- closes the usual SECURITY DEFINER search_path hole without touching them.
--
-- WHERE THIS CAME FROM. Legacy 20260828120200, absorbed under TRZ-338 as 20261126200301 in part 3 (#698). It is held
-- until Sai decides on it, so it was moved into its own pull request. 20261127220000 sorts after every TRZ-338
-- migration (2026112721PPSS) and after the slots the open pull requests hold, so a strict push takes it whichever
-- merges first; if it merges before TRZ-338 parts 2 to 11, those must be renumbered after it.
--
-- TEST: apps/web/supabase/tests/database/vendor-sync-triggers-definer.test.sql (SYN-01..15).
-- ROLLBACK: docs/migrations-rollback/20261127220000_vendor_sync_triggers_security_definer.down.sql.
-- =====================================================

alter function public.sync_vendor_to_lsp_vendors () security definer;
alter function public.sync_vendor_to_lsp_vendors () set search_path = '';

alter function public.sync_lsp_vendor_relationships () security definer;
alter function public.sync_lsp_vendor_relationships () set search_path = '';

alter function public.handle_vendor_relationship_deactivation () security definer;
alter function public.handle_vendor_relationship_deactivation () set search_path = '';

comment on function public.sync_vendor_to_lsp_vendors () is
  'Mirrors an active vendor relationship whose vendor is an LSP into lsp_vendors. SECURITY DEFINER because lsp_vendors belongs to the LSP and the shipper writing the source row has no grant on it; the row is keyed by NEW, which RLS on vendor_relationships already gates. Its upsert also switches an existing mirror row back on and overwrites its vendor_code; nothing reads lsp_vendors.is_active today.';

comment on function public.sync_lsp_vendor_relationships () is
  'When the vendor is an LSP owner''s personal account, adds the shipper to that LSP''s lsp_vendors as a customer it may serve. SECURITY DEFINER for the same reason as sync_vendor_to_lsp_vendors; as the caller, a shipper could not see the LSP and this did nothing.';

comment on function public.handle_vendor_relationship_deactivation () is
  'When a relationship whose vendor is an LSP owner''s personal account stops being active, switches the shipper off in that LSP''s lsp_vendors. SECURITY DEFINER for the same reason as sync_vendor_to_lsp_vendors.';
