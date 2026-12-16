-- Remove duplicate and conflicting rate card policies
-- The "Users can view rate cards for their accounts" policy is too permissive
-- and allows LSP users to see partner draft rate cards
-- We already have a proper "rate_cards_select" policy that handles partner visibility correctly

-- Drop the overly permissive policy
DROP POLICY IF EXISTS "Users can view rate cards for their accounts" ON public.rate_cards;

-- Also drop any other potentially conflicting SELECT policies
-- (keeping only the main rate_cards_select policy)
DROP POLICY IF EXISTS "primary_lsp_view_aggregated_rates" ON public.rate_cards;

-- The remaining "rate_cards_select" policy already handles:
-- 1. Partners can only see their own rate cards
-- 2. Non-partner LSP members can see non-partner cards and non-draft partner cards
-- 3. Vendor accounts can see their rate cards

-- Add a comment to document why we removed these policies
COMMENT ON TABLE public.rate_cards IS 'Rate cards table with RLS. The rate_cards_select policy handles all visibility rules including partner draft restrictions. Other SELECT policies were removed to prevent conflicts.';