-- Update the check constraint on invoice_approval_requests to include 'cancelled'
ALTER TABLE public.invoice_approval_requests 
DROP CONSTRAINT IF EXISTS invoice_approval_requests_status_check;

ALTER TABLE public.invoice_approval_requests 
ADD CONSTRAINT invoice_approval_requests_status_check 
CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled'));