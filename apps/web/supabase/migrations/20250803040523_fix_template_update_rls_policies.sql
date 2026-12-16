-- Fix RLS policies for template update tables

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view template update batches for their templates" ON public.template_update_batches;
DROP POLICY IF EXISTS "Users can view affected cards for their rate cards" ON public.template_update_affected_cards;

-- Create comprehensive policies for template_update_batches
-- Allow authenticated users to create batches for templates they manage
CREATE POLICY "Users can create template update batches"
ON public.template_update_batches
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.charge_templates ct
        WHERE ct.id = template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
);

-- Allow users to view batches for templates they have access to
CREATE POLICY "Users can view template update batches"
ON public.template_update_batches
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.charge_templates ct
        WHERE ct.id = template_id
        AND public.has_role_on_account(ct.lsp_account_id)
    )
);

-- Allow users to update batches they created or have permission to manage
CREATE POLICY "Users can update template update batches"
ON public.template_update_batches
FOR UPDATE
TO authenticated
USING (
    created_by = auth.uid()::uuid OR
    EXISTS (
        SELECT 1 FROM public.charge_templates ct
        WHERE ct.id = template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
)
WITH CHECK (
    created_by = auth.uid()::uuid OR
    EXISTS (
        SELECT 1 FROM public.charge_templates ct
        WHERE ct.id = template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
);

-- Create comprehensive policies for template_update_affected_cards
-- Allow authenticated users to create affected card records
CREATE POLICY "Users can create affected cards records"
ON public.template_update_affected_cards
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.template_update_batches tub
        JOIN public.charge_templates ct ON ct.id = tub.template_id
        WHERE tub.id = batch_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
);

-- Allow users to view affected cards for rate cards they have access to
-- Fixed version that properly checks membership
CREATE POLICY "Users can view affected cards"
ON public.template_update_affected_cards
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = template_update_affected_cards.rate_card_id
        AND (
            -- User is member of the account that owns the rate card
            rc.account_id IN (
                SELECT account_id FROM public.accounts_memberships
                WHERE user_id = auth.uid()
            )
            OR
            -- User is member of the vendor account
            (rc.vendor_account_id IS NOT NULL AND rc.vendor_account_id IN (
                SELECT account_id FROM public.accounts_memberships
                WHERE user_id = auth.uid()
            ))
        )
    )
);

-- Allow users to update affected cards for templates they manage
CREATE POLICY "Users can update affected cards"
ON public.template_update_affected_cards
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.template_update_batches tub
        JOIN public.charge_templates ct ON ct.id = tub.template_id
        WHERE tub.id = batch_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.template_update_batches tub
        JOIN public.charge_templates ct ON ct.id = tub.template_id
        WHERE tub.id = batch_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
);

-- Also need to allow the trigger function to insert records
-- Grant INSERT permission to the authenticated role for service functions
GRANT INSERT, UPDATE, SELECT ON public.template_update_batches TO authenticated;
GRANT INSERT, UPDATE, SELECT ON public.template_update_affected_cards TO authenticated;