-- Migration: Create bulk_validation_batches table for tracking batch validation operations
-- Description: Supports bulk validation of multiple invoices with progress tracking

-- Create bulk_validation_batches table
CREATE TABLE IF NOT EXISTS public.bulk_validation_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  invoice_ids UUID[] NOT NULL,
  total_count INTEGER NOT NULL DEFAULT 0,
  completed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  last_processed_invoice_id UUID,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT valid_status CHECK (status IN ('pending', 'processing', 'completed', 'completed_with_errors', 'failed', 'cancelled'))
);

-- Add comment
COMMENT ON TABLE public.bulk_validation_batches IS 'Tracks bulk validation operations for multiple invoices';

-- Create indexes for performance
CREATE INDEX idx_bulk_validation_batches_account_id ON public.bulk_validation_batches(account_id);
CREATE INDEX idx_bulk_validation_batches_status ON public.bulk_validation_batches(status);
CREATE INDEX idx_bulk_validation_batches_created_by ON public.bulk_validation_batches(created_by);
CREATE INDEX idx_bulk_validation_batches_created_at ON public.bulk_validation_batches(created_at DESC);

-- Enable RLS
ALTER TABLE public.bulk_validation_batches ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can view their own account's bulk validation batches
CREATE POLICY "bulk_validation_batches_select"
  ON public.bulk_validation_batches
  FOR SELECT
  TO authenticated
  USING (
    public.has_role_on_account(account_id)
  );

-- Users with validation permissions can create bulk validation batches
CREATE POLICY "bulk_validation_batches_insert"
  ON public.bulk_validation_batches
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'invoices.process'::public.app_permissions)
  );

-- Users with validation permissions can update bulk validation batches
CREATE POLICY "bulk_validation_batches_update"
  ON public.bulk_validation_batches
  FOR UPDATE
  TO authenticated
  USING (
    public.has_permission(auth.uid(), account_id, 'invoices.process'::public.app_permissions)
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE ON public.bulk_validation_batches TO authenticated;
GRANT ALL ON public.bulk_validation_batches TO service_role;
