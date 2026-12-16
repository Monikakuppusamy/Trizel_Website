-- Add activation fields to subscription_requests table
ALTER TABLE public.subscription_requests 
ADD COLUMN IF NOT EXISTS activated_by UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS subscription_id TEXT;

-- Update the status check constraint to include 'activated'
ALTER TABLE public.subscription_requests 
DROP CONSTRAINT IF EXISTS subscription_requests_status_check;

ALTER TABLE public.subscription_requests 
ADD CONSTRAINT subscription_requests_status_check 
CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'activated'));

-- Add index for faster queries
CREATE INDEX IF NOT EXISTS idx_subscription_requests_status ON public.subscription_requests(status);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_account_status ON public.subscription_requests(account_id, status);