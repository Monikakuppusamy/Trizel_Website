-- Consolidated Invoice Approval System
-- Combines 23 migrations from June 29, 2025
-- Original files from 20250629120000 through 20250629120024

-- ============================================
-- PART 1: Core Notification System
-- ============================================

-- Create notification types and channels if not exists
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_type') THEN
    CREATE TYPE public.notification_type AS ENUM ('info', 'success', 'warning', 'error');
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_channel') THEN
    CREATE TYPE public.notification_channel AS ENUM ('in_app', 'email', 'sms', 'push');
  END IF;
END $$;

-- Create notifications table if not exists
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES public.accounts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type public.notification_type NOT NULL DEFAULT 'info',
    channel public.notification_channel NOT NULL DEFAULT 'in_app',
    status VARCHAR(50) DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'archived')),
    title TEXT,
    body TEXT NOT NULL,
    link TEXT,
    link_text TEXT,
    link_url TEXT, -- Backwards compatibility
    related_entity VARCHAR(100),
    related_entity_id UUID,
    data JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    read_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ
);

-- Add status column if missing
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'notifications' 
                 AND column_name = 'status') THEN
    ALTER TABLE public.notifications ADD COLUMN status VARCHAR(50) DEFAULT 'unread' 
    CHECK (status IN ('unread', 'read', 'archived'));
  END IF;
END $$;

-- Create indexes (drop if exists first to avoid conflicts)
DROP INDEX IF EXISTS idx_notifications_user_id;
DROP INDEX IF EXISTS idx_notifications_account_id;
DROP INDEX IF EXISTS idx_notifications_status;
DROP INDEX IF EXISTS idx_notifications_created_at;
DROP INDEX IF EXISTS idx_notifications_related_entity;

CREATE INDEX idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX idx_notifications_account_id ON public.notifications(account_id);
CREATE INDEX idx_notifications_status ON public.notifications(status);
CREATE INDEX idx_notifications_created_at ON public.notifications(created_at DESC);
CREATE INDEX idx_notifications_related_entity ON public.notifications(related_entity, related_entity_id);

-- Enable RLS
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- RLS policies
DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
CREATE POLICY "notifications_select" ON public.notifications
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR 
  (account_id IS NOT NULL AND public.has_role_on_account(account_id))
);

DROP POLICY IF EXISTS "notifications_update" ON public.notifications;
CREATE POLICY "notifications_update" ON public.notifications
FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
CREATE POLICY "notifications_insert" ON public.notifications
FOR INSERT TO authenticated
WITH CHECK (true); -- Controlled by functions

-- ============================================
-- PART 2: Invoice Approval Core Tables
-- ============================================

-- Add approval columns to invoices if missing
DO $$ 
BEGIN
  -- Add approval_status column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'invoices' 
                 AND column_name = 'approval_status') THEN
    ALTER TABLE public.invoices ADD COLUMN approval_status VARCHAR(50) DEFAULT 'pending' 
    CHECK (approval_status IN ('pending', 'approved', 'rejected', 'cancelled'));
  END IF;

  -- Add approval_comments column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'invoices' 
                 AND column_name = 'approval_comments') THEN
    ALTER TABLE public.invoices ADD COLUMN approval_comments TEXT;
  END IF;

  -- Add approved_by column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'invoices' 
                 AND column_name = 'approved_by') THEN
    ALTER TABLE public.invoices ADD COLUMN approved_by UUID REFERENCES auth.users(id);
  END IF;

  -- Add approved_at column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'invoices' 
                 AND column_name = 'approved_at') THEN
    ALTER TABLE public.invoices ADD COLUMN approved_at TIMESTAMPTZ;
  END IF;

  -- Add updated_at column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'invoices' 
                 AND column_name = 'updated_at') THEN
    ALTER TABLE public.invoices ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW();
  END IF;
END $$;

-- Create invoice approval audit trail
CREATE TABLE IF NOT EXISTS public.invoice_approval_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    action VARCHAR(100) NOT NULL,
    action_by UUID NOT NULL REFERENCES auth.users(id),
    action_at TIMESTAMPTZ DEFAULT NOW(),
    previous_status VARCHAR(50),
    new_status VARCHAR(50),
    comments TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    ip_address INET,
    user_agent TEXT
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_invoice_approval_audit_invoice ON public.invoice_approval_audit(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_approval_audit_action_by ON public.invoice_approval_audit(action_by);
CREATE INDEX IF NOT EXISTS idx_invoice_approval_audit_action_at ON public.invoice_approval_audit(action_at DESC);

-- Enable RLS
ALTER TABLE public.invoice_approval_audit ENABLE ROW LEVEL SECURITY;

-- RLS policies
DROP POLICY IF EXISTS "invoice_approval_audit_select" ON public.invoice_approval_audit;
CREATE POLICY "invoice_approval_audit_select" ON public.invoice_approval_audit
FOR SELECT TO authenticated
USING (
  public.has_role_on_account(account_id)
);

DROP POLICY IF EXISTS "invoice_approval_audit_insert" ON public.invoice_approval_audit;
CREATE POLICY "invoice_approval_audit_insert" ON public.invoice_approval_audit
FOR INSERT TO authenticated
WITH CHECK (
  -- Use settings.manage permission until invoice permissions are added
  public.has_permission(auth.uid(), account_id, 'settings.manage')
);

-- ============================================
-- PART 3: Approval Functions
-- ============================================

-- Drop existing function if it exists with different signature
DROP FUNCTION IF EXISTS public.approve_invoice(uuid, text, boolean);
DROP FUNCTION IF EXISTS public.approve_invoice(uuid, text);
DROP FUNCTION IF EXISTS public.approve_invoice(uuid);

-- Function to approve invoice
CREATE OR REPLACE FUNCTION public.approve_invoice(
  p_invoice_id uuid,
  p_comments text DEFAULT NULL,
  p_ignore_discrepancies boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_invoice record;
  v_result jsonb;
  v_discrepancy_count int;
  v_unresolved_count int;
BEGIN
  -- Get invoice details
  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  -- Check permission (use settings.manage until invoice permissions are added)
  IF NOT public.has_permission(auth.uid(), v_invoice.account_id, 'settings.manage') THEN
    RAISE EXCEPTION 'You do not have permission to approve invoices';
  END IF;

  -- Check if already processed
  IF v_invoice.approval_status IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invoice has already been %', v_invoice.approval_status;
  END IF;

  -- Check for discrepancies if not ignoring
  IF NOT p_ignore_discrepancies THEN
    SELECT 
      COUNT(*) FILTER (WHERE discrepancy_status IS NOT NULL),
      COUNT(*) FILTER (WHERE discrepancy_status = 'unresolved')
    INTO v_discrepancy_count, v_unresolved_count
    FROM public.invoice_line_items
    WHERE invoice_id = p_invoice_id;

    IF v_unresolved_count > 0 THEN
      RAISE EXCEPTION 'Cannot approve invoice with % unresolved discrepancies', v_unresolved_count;
    END IF;
  END IF;

  -- Update invoice
  UPDATE public.invoices
  SET 
    approval_status = 'approved',
    approval_comments = p_comments,
    approved_by = auth.uid(),
    approved_at = NOW(),
    updated_at = NOW()
  WHERE id = p_invoice_id;

  -- Create audit entry
  INSERT INTO public.invoice_approval_audit (
    invoice_id,
    account_id,
    action,
    action_by,
    previous_status,
    new_status,
    comments,
    metadata
  ) VALUES (
    p_invoice_id,
    v_invoice.account_id,
    'approved',
    auth.uid(),
    v_invoice.approval_status,
    'approved',
    p_comments,
    jsonb_build_object(
      'ignore_discrepancies', p_ignore_discrepancies,
      'discrepancy_count', v_discrepancy_count
    )
  );

  -- Send notification to invoice creator
  INSERT INTO public.notifications (
    user_id,
    account_id,
    type,
    channel,
    title,
    body,
    related_entity,
    related_entity_id
  ) VALUES (
    v_invoice.created_by,
    v_invoice.account_id,
    'success'::public.notification_type,
    'in_app'::public.notification_channel,
    'Invoice Approved',
    format('Invoice %s has been approved', v_invoice.invoice_number),
    'invoices',
    p_invoice_id
  );

  v_result := jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'status', 'approved',
    'approved_by', auth.uid(),
    'approved_at', NOW()
  );

  RETURN v_result;
END;
$$;

-- Drop existing function if it exists with different signature
DROP FUNCTION IF EXISTS public.reject_invoice(uuid, text);
DROP FUNCTION IF EXISTS public.reject_invoice(uuid);

-- Function to reject invoice
CREATE OR REPLACE FUNCTION public.reject_invoice(
  p_invoice_id uuid,
  p_comments text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_invoice record;
  v_result jsonb;
BEGIN
  -- Comments are required for rejection
  IF p_comments IS NULL OR trim(p_comments) = '' THEN
    RAISE EXCEPTION 'Comments are required when rejecting an invoice';
  END IF;

  -- Get invoice details
  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  -- Check permission (use settings.manage until invoice permissions are added)
  IF NOT public.has_permission(auth.uid(), v_invoice.account_id, 'settings.manage') THEN
    RAISE EXCEPTION 'You do not have permission to reject invoices';
  END IF;

  -- Check if already processed
  IF v_invoice.approval_status IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invoice has already been %', v_invoice.approval_status;
  END IF;

  -- Update invoice
  UPDATE public.invoices
  SET 
    approval_status = 'rejected',
    approval_comments = p_comments,
    approved_by = auth.uid(),
    approved_at = NOW(),
    updated_at = NOW()
  WHERE id = p_invoice_id;

  -- Create audit entry
  INSERT INTO public.invoice_approval_audit (
    invoice_id,
    account_id,
    action,
    action_by,
    previous_status,
    new_status,
    comments
  ) VALUES (
    p_invoice_id,
    v_invoice.account_id,
    'rejected',
    auth.uid(),
    v_invoice.approval_status,
    'rejected',
    p_comments
  );

  -- Send notification to invoice creator
  INSERT INTO public.notifications (
    user_id,
    account_id,
    type,
    channel,
    title,
    body,
    related_entity,
    related_entity_id
  ) VALUES (
    v_invoice.created_by,
    v_invoice.account_id,
    'error'::public.notification_type,
    'in_app'::public.notification_channel,
    'Invoice Rejected',
    format('Invoice %s has been rejected: %s', v_invoice.invoice_number, p_comments),
    'invoices',
    p_invoice_id
  );

  v_result := jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'status', 'rejected',
    'rejected_by', auth.uid(),
    'rejected_at', NOW()
  );

  RETURN v_result;
END;
$$;

-- Drop existing function if it exists with different signature
DROP FUNCTION IF EXISTS public.cancel_invoice_approval(uuid, text);
DROP FUNCTION IF EXISTS public.cancel_invoice_approval(uuid);

-- Function to cancel invoice approval
CREATE OR REPLACE FUNCTION public.cancel_invoice_approval(
  p_invoice_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_invoice record;
  v_result jsonb;
BEGIN
  -- Get invoice details
  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  -- Check if user created the invoice or has manage permission
  IF v_invoice.created_by != auth.uid() AND 
     NOT public.has_permission(auth.uid(), v_invoice.account_id, 'settings.manage') THEN
    RAISE EXCEPTION 'You do not have permission to cancel this invoice approval';
  END IF;

  -- Check if can be cancelled
  IF v_invoice.approval_status NOT IN ('pending', 'rejected') THEN
    RAISE EXCEPTION 'Only pending or rejected invoices can be cancelled';
  END IF;

  -- Update invoice
  UPDATE public.invoices
  SET 
    approval_status = 'cancelled',
    approval_comments = COALESCE(p_reason, 'Cancelled by user'),
    updated_at = NOW()
  WHERE id = p_invoice_id;

  -- Create audit entry
  INSERT INTO public.invoice_approval_audit (
    invoice_id,
    account_id,
    action,
    action_by,
    previous_status,
    new_status,
    comments
  ) VALUES (
    p_invoice_id,
    v_invoice.account_id,
    'cancelled',
    auth.uid(),
    v_invoice.approval_status,
    'cancelled',
    p_reason
  );

  v_result := jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'status', 'cancelled',
    'cancelled_by', auth.uid(),
    'cancelled_at', NOW()
  );

  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.approve_invoice(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_invoice(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_invoice_approval(uuid, text) TO authenticated;

-- ============================================
-- PART 4: Magic Link Approval Access
-- ============================================

-- Create approval tokens table
CREATE TABLE IF NOT EXISTS public.invoice_approval_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES public.accounts(id),
    token UUID NOT NULL DEFAULT gen_random_uuid(),
    approver_email VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
    used_at TIMESTAMPTZ,
    used_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    UNIQUE(token)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_invoice_approval_tokens_token ON public.invoice_approval_tokens(token);
CREATE INDEX IF NOT EXISTS idx_invoice_approval_tokens_expires ON public.invoice_approval_tokens(expires_at);

-- Enable RLS
ALTER TABLE public.invoice_approval_tokens ENABLE ROW LEVEL SECURITY;

-- Policy for token access (no auth required for token validation)
CREATE POLICY "invoice_approval_tokens_select" ON public.invoice_approval_tokens
FOR SELECT TO anon, authenticated
USING (true);

-- Drop existing function if it exists with different signature
DROP FUNCTION IF EXISTS public.approve_invoice_via_token(uuid, text, text);
DROP FUNCTION IF EXISTS public.approve_invoice_via_token(uuid, text);

-- Function to approve via token
CREATE OR REPLACE FUNCTION public.approve_invoice_via_token(
  p_token uuid,
  p_action text,
  p_comments text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_token record;
  v_result jsonb;
BEGIN
  -- Validate action
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid action';
  END IF;

  -- Get token
  SELECT * INTO v_token
  FROM public.invoice_approval_tokens
  WHERE token = p_token
  AND expires_at > NOW()
  AND used_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired token';
  END IF;

  -- Mark token as used
  UPDATE public.invoice_approval_tokens
  SET 
    used_at = NOW(),
    used_by = auth.uid()
  WHERE id = v_token.id;

  -- Process approval/rejection
  IF p_action = 'approve' THEN
    SELECT approve_invoice(v_token.invoice_id, p_comments) INTO v_result;
  ELSE
    SELECT reject_invoice(v_token.invoice_id, COALESCE(p_comments, 'Rejected via email')) INTO v_result;
  END IF;

  RETURN v_result;
END;
$$;

-- Grant public access to token approval
GRANT EXECUTE ON FUNCTION public.approve_invoice_via_token(uuid, text, text) TO anon, authenticated;

-- ============================================
-- PART 5: User Dashboard Functions
-- ============================================

-- Drop existing function if it exists
DROP FUNCTION IF EXISTS public.get_user_invoice_summary();

-- Function to get user invoice summary
CREATE OR REPLACE FUNCTION public.get_user_invoice_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'pending_approval', COUNT(*) FILTER (WHERE approval_status = 'pending'),
    'approved', COUNT(*) FILTER (WHERE approval_status = 'approved'),
    'rejected', COUNT(*) FILTER (WHERE approval_status = 'rejected'),
    'total', COUNT(*)
  ) INTO v_result
  FROM public.invoices
  WHERE created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = invoices.account_id
    AND user_id = auth.uid()
  );

  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.get_user_invoice_summary() TO authenticated;

-- ============================================
-- PART 6: Shared Rate Cards Support
-- ============================================

-- Note: Rate card permissions will be added in later migrations (July 8)
-- This section reserved for future rate card support

-- ============================================
-- PART 7: Validation and Trigger Updates
-- ============================================

-- Drop existing function if it exists
DROP FUNCTION IF EXISTS public.validate_invoice_line_items() CASCADE;

-- Update invoice validation trigger
CREATE OR REPLACE FUNCTION public.validate_invoice_line_items()
RETURNS TRIGGER AS $$
BEGIN
  -- Skip validation for draft invoices
  -- This trigger currently does nothing but can be extended
  -- to perform validation logic in the future
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger if not exists
DROP TRIGGER IF EXISTS validate_invoice_line_items_trigger ON public.invoice_line_items;
CREATE TRIGGER validate_invoice_line_items_trigger
  BEFORE INSERT OR UPDATE ON public.invoice_line_items
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_invoice_line_items();

-- ============================================
-- PART 8: Import Sample Rate Cards Function
-- ============================================

-- Drop existing function if it exists with different signature
DROP FUNCTION IF EXISTS public.import_sample_rate_cards(uuid, integer);
DROP FUNCTION IF EXISTS public.import_sample_rate_cards(uuid);

-- Function to import sample rate cards
CREATE OR REPLACE FUNCTION public.import_sample_rate_cards(
  p_account_id uuid,
  p_count integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_carrier_id uuid;
  v_service_type_id uuid;
  v_rate_card_id uuid;
  v_created_count integer := 0;
  v_result jsonb;
BEGIN
  -- Check permission (use settings.manage until rate_cards permissions are added)
  IF NOT public.has_permission(auth.uid(), p_account_id, 'settings.manage') THEN
    RAISE EXCEPTION 'You do not have permission to import rate cards';
  END IF;

  -- Get default carrier and service type
  SELECT id INTO v_carrier_id FROM public.carriers LIMIT 1;
  SELECT id INTO v_service_type_id FROM public.service_types WHERE service_type = 'FCL' LIMIT 1;

  -- Create sample rate cards
  FOR i IN 1..p_count LOOP
    INSERT INTO public.rate_cards (
      account_id,
      rate_card_id,
      rate_card_name,
      carrier_id,
      service_type_id,
      base_currency,
      created_by
    ) VALUES (
      p_account_id,
      'SAMPLE-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(i::text, 4, '0'),
      'Sample Rate Card ' || i,
      v_carrier_id,
      v_service_type_id,
      CASE WHEN i % 3 = 0 THEN 'EUR' ELSE 'USD' END,
      auth.uid()
    ) RETURNING id INTO v_rate_card_id;

    v_created_count := v_created_count + 1;
  END LOOP;

  v_result := jsonb_build_object(
    'success', true,
    'created_count', v_created_count
  );

  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.import_sample_rate_cards(uuid, integer) TO authenticated;

-- ============================================
-- PART 9: Fix User Accounts View
-- ============================================

-- Drop existing view first if it exists
DROP VIEW IF EXISTS public.user_accounts;

-- Create user_accounts view
CREATE VIEW public.user_accounts AS
SELECT 
  a.id,
  a.name,
  a.slug,
  a.picture_url,
  CASE 
    WHEN a.is_personal_account THEN 'personal'
    ELSE 'team'
  END as account_type,
  CASE 
    WHEN a.is_personal_account THEN true
    ELSE EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.account_id = a.id
      AND am.user_id = auth.uid()
      AND am.account_role = (
        SELECT name FROM public.roles 
        WHERE hierarchy_level = 1
      )
    )
  END as is_owner
FROM public.accounts a
WHERE 
  a.primary_owner_user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.account_id = a.id
    AND am.user_id = auth.uid()
  );

-- Grant permissions
GRANT SELECT ON public.user_accounts TO authenticated;

-- ============================================
-- PART 10: Comments
-- ============================================

COMMENT ON TABLE public.notifications IS 'Stores all user notifications across the system';
COMMENT ON TABLE public.invoice_approval_audit IS 'Audit trail for all invoice approval actions';
COMMENT ON TABLE public.invoice_approval_tokens IS 'Magic link tokens for email-based invoice approval';
COMMENT ON FUNCTION approve_invoice IS 'Approves an invoice with optional comments';
COMMENT ON FUNCTION reject_invoice IS 'Rejects an invoice with required comments';
COMMENT ON FUNCTION approve_invoice_via_token IS 'Approves or rejects an invoice using a magic link token';