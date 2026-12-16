-- =====================================================
-- GRANT TAX RATE PERMISSIONS TO ROLES
-- Must be in separate migration since enum values were added in previous migration
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Grant tax_rates permissions to existing roles
-- Owner gets full tax_rates management
INSERT INTO public.role_permissions (role, permission) VALUES
  ('owner', 'tax_rates.view'),
  ('owner', 'tax_rates.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Invoice Admin gets full tax_rates management (manages billing/rate cards)
INSERT INTO public.role_permissions (role, permission) VALUES
  ('invoice_admin', 'tax_rates.view'),
  ('invoice_admin', 'tax_rates.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Invoice Approver can view tax rates (needed to verify invoice taxes)
INSERT INTO public.role_permissions (role, permission) VALUES
  ('invoice_approver', 'tax_rates.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Invoice Processor can view tax rates (needed to process invoice taxes)
INSERT INTO public.role_permissions (role, permission) VALUES
  ('invoice_processor', 'tax_rates.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Invoice Viewer can view tax rates (read-only)
INSERT INTO public.role_permissions (role, permission) VALUES
  ('invoice_viewer', 'tax_rates.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Member role gets basic viewing permission
INSERT INTO public.role_permissions (role, permission) VALUES
  ('member', 'tax_rates.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Update the RLS policy on account_tax_rates to use the proper permission
-- First drop the temporary policy
DROP POLICY IF EXISTS "account_tax_rates_manage" ON public.account_tax_rates;

-- Create the proper policy with permission check
CREATE POLICY "account_tax_rates_manage" ON public.account_tax_rates
  FOR ALL
  TO authenticated
  USING (
    public.has_permission(auth.uid(), account_id, 'tax_rates.manage'::app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'tax_rates.manage'::app_permissions)
  );
