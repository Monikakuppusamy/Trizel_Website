-- Drop the existing RLS policies
DROP POLICY IF EXISTS "Allow vendors to manage their own mappings" ON public.vendor_charge_code_mappings;
DROP POLICY IF EXISTS "Allow service_role to bypass RLS" ON public.vendor_charge_code_mappings;

-- Drop the custom is_member_of function as we should use existing functions
DROP FUNCTION IF EXISTS public.is_member_of(uuid);

-- Create new RLS policies using the existing has_role_on_account function
CREATE POLICY "Allow team members to view mappings"
ON public.vendor_charge_code_mappings
FOR SELECT
USING (public.has_role_on_account(vendor_account_id));

CREATE POLICY "Allow team members with permission to manage mappings"
ON public.vendor_charge_code_mappings
FOR INSERT
WITH CHECK (public.has_permission(auth.uid(), vendor_account_id, 'settings.manage'::app_permissions));

CREATE POLICY "Allow team members with permission to update mappings"
ON public.vendor_charge_code_mappings
FOR UPDATE
USING (public.has_permission(auth.uid(), vendor_account_id, 'settings.manage'::app_permissions))
WITH CHECK (public.has_permission(auth.uid(), vendor_account_id, 'settings.manage'::app_permissions));

CREATE POLICY "Allow team members with permission to delete mappings"
ON public.vendor_charge_code_mappings
FOR DELETE
USING (public.has_permission(auth.uid(), vendor_account_id, 'settings.manage'::app_permissions));