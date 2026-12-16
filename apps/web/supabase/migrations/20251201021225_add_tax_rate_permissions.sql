-- =====================================================
-- ADD TAX RATE PERMISSIONS
-- New permissions for tax rate management
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Add new permission values to app_permissions enum
ALTER TYPE public.app_permissions ADD VALUE IF NOT EXISTS 'tax_rates.view';
ALTER TYPE public.app_permissions ADD VALUE IF NOT EXISTS 'tax_rates.manage';
