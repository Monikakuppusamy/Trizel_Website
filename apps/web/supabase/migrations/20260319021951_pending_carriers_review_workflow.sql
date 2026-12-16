/*
 * -------------------------------------------------------
 * Migration: Pending Carriers Review Workflow
 *
 * Adds a review workflow for carriers created during rate card uploads.
 * Instead of silently auto-creating carriers, they are created with
 * status 'pending_review' and require Super Admin approval.
 * -------------------------------------------------------
 */

-- 1. Add review workflow columns to carriers table
ALTER TABLE public.carriers
ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'pending_review', 'rejected'));

ALTER TABLE public.carriers
ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE public.carriers
ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users;

ALTER TABLE public.carriers
ADD COLUMN IF NOT EXISTS merged_into_carrier_id UUID REFERENCES public.carriers(id);

ALTER TABLE public.carriers
ADD COLUMN IF NOT EXISTS submitted_by_account_id UUID REFERENCES public.accounts(id);

-- 2. Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_carriers_status ON public.carriers(status);
CREATE INDEX IF NOT EXISTS idx_carriers_merged_into ON public.carriers(merged_into_carrier_id);

-- 3. Update RLS insert policy to allow authenticated users to create pending carriers
DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;

CREATE POLICY "carriers_insert" ON public.carriers
FOR INSERT TO authenticated WITH CHECK (
    public.is_super_admin()
    OR status = 'pending_review'
);

-- 4. Function to merge a pending carrier into an existing active carrier
-- Updates all FK references across tables atomically
CREATE OR REPLACE FUNCTION public.merge_pending_carrier(
    pending_carrier_id UUID,
    target_carrier_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = '' AS $$
BEGIN
    -- Only super admins can merge
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'Access denied: super admin required';
    END IF;

    -- Validate pending carrier exists and is in pending_review status
    IF NOT EXISTS (
        SELECT 1 FROM public.carriers
        WHERE id = pending_carrier_id AND status = 'pending_review'
    ) THEN
        RAISE EXCEPTION 'Pending carrier not found or not in pending_review status';
    END IF;

    -- Validate target carrier exists and is active
    IF NOT EXISTS (
        SELECT 1 FROM public.carriers
        WHERE id = target_carrier_id AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'Target carrier not found or not active';
    END IF;

    -- Prevent merging into self
    IF pending_carrier_id = target_carrier_id THEN
        RAISE EXCEPTION 'Cannot merge a carrier into itself';
    END IF;

    -- Update all rate_card_lane_pairs referencing the pending carrier
    UPDATE public.rate_card_lane_pairs
    SET carrier_id = target_carrier_id
    WHERE carrier_id = pending_carrier_id;

    -- Update all rate_cards referencing the pending carrier
    UPDATE public.rate_cards
    SET carrier_id = target_carrier_id
    WHERE carrier_id = pending_carrier_id;

    -- Update all invoices referencing the pending carrier
    UPDATE public.invoices
    SET carrier_id = target_carrier_id
    WHERE carrier_id = pending_carrier_id;

    -- Update all validation_exceptions referencing the pending carrier
    UPDATE public.validation_exceptions
    SET carrier_id = target_carrier_id
    WHERE carrier_id = pending_carrier_id;

    -- Mark the pending carrier as merged/rejected
    UPDATE public.carriers
    SET status = 'rejected',
        merged_into_carrier_id = target_carrier_id,
        reviewed_at = now(),
        reviewed_by = (SELECT auth.uid())
    WHERE id = pending_carrier_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.merge_pending_carrier(UUID, UUID) TO authenticated;

-- 5. Function to approve a pending carrier (set to active)
CREATE OR REPLACE FUNCTION public.approve_pending_carrier(
    p_carrier_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = '' AS $$
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'Access denied: super admin required';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.carriers
        WHERE id = p_carrier_id AND status = 'pending_review'
    ) THEN
        RAISE EXCEPTION 'Carrier not found or not in pending_review status';
    END IF;

    UPDATE public.carriers
    SET status = 'active',
        reviewed_at = now(),
        reviewed_by = (SELECT auth.uid())
    WHERE id = p_carrier_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_pending_carrier(UUID) TO authenticated;

-- 6. Function to reject a pending carrier
CREATE OR REPLACE FUNCTION public.reject_pending_carrier(
    p_carrier_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = '' AS $$
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'Access denied: super admin required';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.carriers
        WHERE id = p_carrier_id AND status = 'pending_review'
    ) THEN
        RAISE EXCEPTION 'Carrier not found or not in pending_review status';
    END IF;

    UPDATE public.carriers
    SET status = 'rejected',
        reviewed_at = now(),
        reviewed_by = (SELECT auth.uid())
    WHERE id = p_carrier_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reject_pending_carrier(UUID) TO authenticated;
