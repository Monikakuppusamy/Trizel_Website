-- =====================================================
-- VENDOR TOLERANCE OVERRIDES
-- Per-vendor tolerance configuration for invoice validation
-- Overrides account-level defaults in rate_matching_rules.match_config
-- =====================================================

-- 1. VENDOR TOLERANCE OVERRIDES TABLE
CREATE TABLE IF NOT EXISTS public.vendor_tolerance_overrides (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    vendor_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,

    -- Tolerance configuration
    tolerance_percent DECIMAL(5,2) DEFAULT 5.0,
    tolerance_fixed DECIMAL(12,2) DEFAULT 10.0,
    tolerance_strategy VARCHAR(30) NOT NULL DEFAULT 'whichever_greater'
        CHECK (tolerance_strategy IN ('whichever_greater', 'percentage_only', 'fixed_only')),

    is_active BOOLEAN DEFAULT true,
    notes TEXT,

    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),

    -- One override per vendor per account
    UNIQUE(account_id, vendor_account_id)
);

-- Enable RLS
ALTER TABLE public.vendor_tolerance_overrides ENABLE ROW LEVEL SECURITY;

-- Revoke default access
REVOKE ALL ON public.vendor_tolerance_overrides FROM authenticated, service_role;

-- Grant access
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vendor_tolerance_overrides TO authenticated, service_role;

-- Indexes
CREATE INDEX IF NOT EXISTS ix_vendor_tolerance_overrides_account_id
    ON public.vendor_tolerance_overrides(account_id);
CREATE INDEX IF NOT EXISTS ix_vendor_tolerance_overrides_vendor_account_id
    ON public.vendor_tolerance_overrides(vendor_account_id);

-- RLS Policies

-- Read: anyone with role on the account
CREATE POLICY vendor_tolerance_overrides_read
    ON public.vendor_tolerance_overrides
    FOR SELECT
    TO authenticated
    USING (
        public.has_role_on_account(account_id)
    );

-- Insert: users with rate_cards.manage permission
CREATE POLICY vendor_tolerance_overrides_insert
    ON public.vendor_tolerance_overrides
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- Update: users with rate_cards.manage permission
CREATE POLICY vendor_tolerance_overrides_update
    ON public.vendor_tolerance_overrides
    FOR UPDATE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    )
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- Delete: users with rate_cards.manage permission
CREATE POLICY vendor_tolerance_overrides_delete
    ON public.vendor_tolerance_overrides
    FOR DELETE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- Timestamp trigger
CREATE TRIGGER vendor_tolerance_overrides_set_timestamps
    BEFORE INSERT OR UPDATE ON public.vendor_tolerance_overrides
    FOR EACH ROW EXECUTE FUNCTION public.trigger_set_timestamps();

-- User tracking trigger
CREATE TRIGGER vendor_tolerance_overrides_set_user_tracking
    BEFORE INSERT OR UPDATE ON public.vendor_tolerance_overrides
    FOR EACH ROW EXECUTE FUNCTION public.trigger_set_user_tracking();
