-- =====================================================
-- Add Subcontractor Permission to Enum
-- =====================================================
-- This must be in a separate migration because PostgreSQL requires
-- the enum value to be committed before it can be used

-- Add the new permission to the app_permissions enum if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum 
    WHERE enumlabel = 'subcontractors.manage' 
    AND enumtypid = 'public.app_permissions'::regtype
  ) THEN
    ALTER TYPE public.app_permissions ADD VALUE 'subcontractors.manage';
  END IF;
END $$;