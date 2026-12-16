/*
 * Rollback for 20261127140000_restrict_rate_card_approvals_writes.sql
 *
 * WARNING: this restores the previous access. After it runs, any signed-in user can insert a
 * row into public.rate_card_approvals, any member of a row's account can insert, change and
 * delete that account's approval rows, the named approver can change their own row (status,
 * token, expiry, sequence, approver), and every signed-in user who can see a row can read its
 * approval_token again (table-level SELECT is granted back to authenticated, and the view
 * public.pending_rate_card_approvals carries the token column again). Use it only to back out a
 * deploy that broke a flow, and re-apply the migration, or an equivalent, afterwards.
 *
 * AFTER A ROLLBACK EVERY PENDING APPROVAL'S TOKEN REACHES THE BROWSER: the view carries the token
 * again, and getPendingApprovals (the pending list, its badge and the vendor page) spreads the
 * select * rows from the view into client props. Run the rollback only as a short step, and prefer
 * to fix forward.
 *
 * The application change that shipped with the migration (token read with the admin client, the
 * by-id approval action, the view without the token) keeps working after this rollback: it never
 * needs the token column to be readable.
 *
 * The original permissive policies were never touched by the migration and are left as they are.
 * NOT undone here, on purpose: the REVOKE TRUNCATE (nothing in the application truncates the
 * table, and row level security does not govern TRUNCATE), SELECT for anon (anon had no use for
 * it and the policies show it no rows), and the explicit service_role grants (harmless: the
 * service role already held them).
 *
 * Independent of 20261127130000_harden_rate_card_approval_function.sql: neither file reads or
 * changes the other's objects.
 */
DROP POLICY IF EXISTS "rate_card_approvals_gate_insert" ON public.rate_card_approvals;
DROP POLICY IF EXISTS "rate_card_approvals_gate_update" ON public.rate_card_approvals;
DROP POLICY IF EXISTS "rate_card_approvals_gate_delete" ON public.rate_card_approvals;

-- Table-level SELECT back for signed-in users (this also covers the token column).
GRANT SELECT ON TABLE public.rate_card_approvals TO authenticated;

-- The view as it stood before: with approval_token.
DROP VIEW IF EXISTS public.pending_rate_card_approvals;

CREATE VIEW public.pending_rate_card_approvals
WITH (security_invoker = true) AS
SELECT
    rca.id,
    rca.rate_card_id,
    rc.rate_card_name,
    rc.account_id,
    -- Properly resolve vendor/partner name
    CASE
        -- Partner rate cards - get partner account name
        WHEN rc.partner_relationship_id IS NOT NULL THEN
            COALESCE(
                (SELECT name FROM public.accounts
                 WHERE primary_owner_user_id = pr.partner_user_id
                 AND is_personal_account = true),
                pr.partner_code,
                'Partner'
            )
        -- Vendor relationship rate cards
        WHEN rc.vendor_relationship_id IS NOT NULL THEN
            COALESCE(vr.vendor_name, rc.vendor_name)
        -- LSP template rate cards
        WHEN rc.vendor_account_id IS NOT NULL THEN
            (SELECT name FROM public.accounts WHERE id = rc.vendor_account_id)
        -- Fallback
        ELSE
            COALESCE(rc.vendor_name, 'Unknown')
    END as vendor_name,
    rca.approver_email,
    rca.approver_name,
    rca.approval_role,
    rca.approval_sequence,
    rca.is_final_approver,
    rca.approval_token,
    rca.created_at,
    -- Additional fields for UI
    rc.effective_from,
    rc.effective_to,
    rc.base_currency,
    rc.vendor_account_id,
    rc.vendor_relationship_id,
    rc.partner_relationship_id,
    -- Account info for URL generation
    sa.slug AS account_slug,
    -- Include relationship type for frontend
    CASE
        WHEN rc.partner_relationship_id IS NOT NULL THEN 'partner'
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 'vendor'
        WHEN rc.vendor_account_id IS NOT NULL THEN 'lsp'
        ELSE 'unknown'
    END as rate_card_type,
    -- Include partner/vendor account details for display
    CASE
        WHEN rc.partner_relationship_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type
                FROM public.accounts
                WHERE primary_owner_user_id = pr.partner_user_id
                AND is_personal_account = true
            ) acc)
        WHEN rc.vendor_relationship_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type
                FROM public.accounts
                WHERE id = vr.vendor_account_id
            ) acc)
        WHEN rc.vendor_account_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type
                FROM public.accounts
                WHERE id = rc.vendor_account_id
            ) acc)
        ELSE NULL
    END as vendor_account_details
FROM public.rate_card_approvals rca
JOIN public.rate_cards rc ON rca.rate_card_id = rc.id
LEFT JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
LEFT JOIN public.partner_relationships pr ON rc.partner_relationship_id = pr.id
JOIN public.accounts sa ON rc.account_id = sa.id
WHERE rca.approval_status = 'pending'
ORDER BY rca.created_at DESC;

GRANT SELECT ON public.pending_rate_card_approvals TO authenticated;

COMMENT ON VIEW public.pending_rate_card_approvals IS 'Pending rate card approvals with security_invoker to respect RLS policies.';
COMMENT ON TABLE public.rate_card_approvals IS 'Tracks individual approval requests and their status for rate cards';
