-- Fix the status column type issue in invoice_approval_requests
-- The status column should be varchar, not invoice_status enum

-- First check if we need to fix this
DO $$
BEGIN
    -- Check if the status column is using the wrong type
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'invoice_approval_requests'
        AND column_name = 'status'
        AND data_type = 'USER-DEFINED'
    ) THEN
        -- Drop the constraint first
        ALTER TABLE public.invoice_approval_requests 
        DROP CONSTRAINT IF EXISTS invoice_approval_requests_status_check;
        
        -- Convert the column to varchar
        ALTER TABLE public.invoice_approval_requests 
        ALTER COLUMN status TYPE varchar(50) USING status::text;
        
        -- Re-add the constraint
        ALTER TABLE public.invoice_approval_requests 
        ADD CONSTRAINT invoice_approval_requests_status_check 
        CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled'));
    END IF;
END $$;