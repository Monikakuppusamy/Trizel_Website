-- Add review fields to shipper_account_applications
ALTER TABLE public.shipper_account_applications
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_notes TEXT,
  ADD COLUMN IF NOT EXISTS created_account_id UUID REFERENCES public.accounts(id);

-- Add review fields to lsp_account_applications  
ALTER TABLE public.lsp_account_applications
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_notes TEXT,
  ADD COLUMN IF NOT EXISTS created_account_id UUID REFERENCES public.accounts(id);

-- Add review fields to account_documents
ALTER TABLE public.account_documents
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_shipper_applications_status ON public.shipper_account_applications(application_status);
CREATE INDEX IF NOT EXISTS idx_lsp_applications_status ON public.lsp_account_applications(status);
CREATE INDEX IF NOT EXISTS idx_account_documents_shipper_app ON public.account_documents(shipper_application_id);
CREATE INDEX IF NOT EXISTS idx_account_documents_lsp_app ON public.account_documents(lsp_application_id);

-- Add account_type column to accounts table if not exists
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS account_type TEXT CHECK (account_type IN ('personal', 'shipper', 'lsp', 'vendor'));

-- Update existing personal accounts
UPDATE public.accounts 
SET account_type = 'personal' 
WHERE is_personal_account = true AND account_type IS NULL;

-- Update existing team accounts based on their features/context
-- This is a placeholder - you may need to adjust based on your existing data
UPDATE public.accounts 
SET account_type = 'shipper' 
WHERE is_personal_account = false AND account_type IS NULL;