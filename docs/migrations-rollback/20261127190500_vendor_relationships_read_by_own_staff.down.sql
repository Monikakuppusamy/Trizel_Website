-- Rollback of 20261127190500_vendor_relationships_read_by_own_staff.sql
--
-- Puts back the two policies 20250108121001_vendor_management_system.sql wrote, in their words: any seat on the shipper
-- account reads and writes the shipper's relationships (vendor_relationships_shipper_all, FOR ALL), and any seat on the
-- vendor account reads the vendor's (vendor_relationships_vendor_view). Run it deliberately: it lets a guest seat on
-- either party read that party's relationships with everyone else again.
--
-- Drops the three write policies the migration split out of shipper_all, its read rule and the function it added,
-- trz_caller_is_shipper_of. dom182's restrictive guest_vendor policies were not touched by the migration and are not
-- touched here.

drop policy if exists vendor_relationships_select on public.vendor_relationships;
drop policy if exists vendor_relationships_shipper_insert on public.vendor_relationships;
drop policy if exists vendor_relationships_shipper_update on public.vendor_relationships;
drop policy if exists vendor_relationships_shipper_delete on public.vendor_relationships;
drop function if exists public.trz_caller_is_shipper_of(uuid);

CREATE POLICY vendor_relationships_shipper_all ON public.vendor_relationships
  FOR ALL
  USING (
    shipper_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    shipper_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

CREATE POLICY vendor_relationships_vendor_view ON public.vendor_relationships
  FOR SELECT
  USING (
    vendor_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );
