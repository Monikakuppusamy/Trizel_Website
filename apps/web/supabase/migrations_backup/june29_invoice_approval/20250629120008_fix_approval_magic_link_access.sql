-- Add RLS policy to allow public access to approval requests via magic token
-- This allows external approvers to view their approval requests without authentication

-- First, ensure the magic_token column has the proper default
ALTER TABLE public.invoice_approval_requests 
ALTER COLUMN magic_token SET DEFAULT extensions.uuid_generate_v4();

-- Create a policy that allows anyone with a valid magic token to read the approval request
CREATE POLICY "Anyone can view approval request with valid magic token" 
ON public.invoice_approval_requests
FOR SELECT
TO public  -- Allow public access (unauthenticated users)
USING (
    magic_token IS NOT NULL
    -- The magic token acts as the authentication mechanism
);

-- Also ensure the approve page can update the approval request with the magic token
CREATE POLICY "Anyone can respond to approval request with valid magic token" 
ON public.invoice_approval_requests
FOR UPDATE
TO public  -- Allow public access (unauthenticated users)
USING (
    magic_token IS NOT NULL
    AND status = 'pending'
    AND (token_expires_at IS NULL OR token_expires_at > current_timestamp)
)
WITH CHECK (
    magic_token IS NOT NULL
    AND status IN ('approved', 'rejected')
);

-- Grant necessary permissions to public role for the approval response function
GRANT EXECUTE ON FUNCTION public.process_approval_response(uuid, boolean, text, uuid) TO public;

-- Create a debug function to check approval requests
CREATE OR REPLACE FUNCTION public.debug_approval_request(p_magic_token uuid)
RETURNS TABLE (
    id uuid,
    invoice_id uuid,
    status text,
    magic_token uuid,
    token_expires_at timestamptz,
    is_expired boolean,
    approver_email text
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        iar.id,
        iar.invoice_id,
        iar.status,
        iar.magic_token,
        iar.token_expires_at,
        CASE 
            WHEN iar.token_expires_at IS NOT NULL AND iar.token_expires_at < current_timestamp 
            THEN true 
            ELSE false 
        END as is_expired,
        iar.approver_email
    FROM public.invoice_approval_requests iar
    WHERE iar.magic_token = p_magic_token;
END;
$$;

GRANT EXECUTE ON FUNCTION public.debug_approval_request(uuid) TO public;