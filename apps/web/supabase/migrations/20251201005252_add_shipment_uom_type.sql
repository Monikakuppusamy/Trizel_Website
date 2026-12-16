-- =====================================================
-- ADD SHIPMENT UOM TYPE
-- Adds 'SHIPMENT' to uom_type enum for Per BL / Per Shipment charges
-- =====================================================

-- 1. Add 'SHIPMENT' value to the uom_type enum
-- Note: Cannot use new enum value in same transaction, so we only add the enum here
ALTER TYPE public.uom_type ADD VALUE IF NOT EXISTS 'SHIPMENT';
